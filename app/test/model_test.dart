import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:rafiq/agent/agent_service.dart';
import 'package:rafiq/agent/calculator.dart';
import 'package:rafiq/agent/tools.dart';
import 'package:rafiq/chat/chat_screen.dart';
import 'package:rafiq/memory/memory_search.dart';
import 'package:rafiq/memory/memory_store.dart';
import 'package:rafiq/model/free_client.dart';
import 'package:rafiq/model/gemini_client.dart';
import 'package:rafiq/model/model_types.dart';
import 'package:rafiq/model/settings.dart';
import 'package:rafiq/model/transport.dart';

class FakeKeys implements KeyStore {
  List<int>? value;
  @override
  Future<List<int>?> read() async => value;
  @override
  Future<void> write(List<int> key) async => value = key;
}

class FakeBlobs implements BlobStore {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String blob) async => value = blob;
}

class FakeTransport implements HttpTransport {
  FakeTransport(this.status, this.body);
  final int status;
  final String body;
  Uri? url;
  Map<String, String>? headers;
  String? sentBody;

  @override
  Future<TransportResponse> post(
    Uri url, {
    required Map<String, String> headers,
    required String body,
  }) async {
    this.url = url;
    this.headers = headers;
    sentBody = body;
    return TransportResponse(status, Stream.value(utf8.encode(this.body)));
  }
}

class ScriptedClient implements ModelClient {
  ScriptedClient(this.turns);
  final List<List<ModelEvent>> turns;
  final requests = <ModelRequest>[];

  @override
  Stream<ModelEvent> streamTurn(ModelRequest request) async* {
    requests.add(request);
    for (final event in turns[requests.length - 1]) {
      yield event;
    }
  }
}

class FakeSettings implements SettingsStore {
  FakeSettings(this.value);
  ModelSettings value;
  @override
  Future<ModelSettings> load() async => value;
  @override
  Future<void> save(ModelSettings settings) async => value = settings;
}

void main() {
  test('بحث الذاكرة يطي الهمزات ويحقن الصلة فقط', () {
    final facts = ['أحب القهوة العربية', 'اجتماعي الخميس', 'إعداداتي داكنة'];
    expect(searchMemory(facts, 'ما الاعدادات؟'), ['إعداداتي داكنة']);
    expect(searchMemory(facts, 'ماذا أشرب؟'), isEmpty);
    expect(normalizeArabic('الإعدادات'), 'الاعدادات');
  });

  test('حاسبة آمنة ترفض التنفيذي', () {
    expect(calculate('(15*4)/3'), 20);
    expect(calculate('sqrt(2)'), closeTo(1.4142, 0.001));
    expect(calculate('٢^١٠'), 1024);
    expect(() => calculate('system("id")'), throwsFormatException);
    expect(() => calculate('1/0'), throwsFormatException);
  });

  test('تحليل بث Gemini نص وأداة، والأفكار محجوبة', () async {
    final events = await parseGeminiEvent(
      jsonEncode({
        'candidates': [
          {
            'content': {
              'parts': [
                {'text': 'سر', 'thought': true},
                {'text': 'أهلاً '},
                {
                  'functionCall': {
                    'name': 'remember',
                    'args': {'fact': 'أحب القهوة'},
                  },
                },
              ],
            },
          },
        ],
      }),
    ).toList();
    expect(events, hasLength(2));
    expect((events.first as TextDelta).text, 'أهلاً ');
    expect((events.last as ToolCall).name, 'remember');
  });

  test('عميل Gemini: مفتاح في الترويسة لا الرابط، وبث SSE', () async {
    final transport = FakeTransport(
      200,
      'data: {"candidates":[{"content":{"parts":[{"text":"سلام"}]}}]}\n\n',
    );
    final client = GeminiClient(
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      transport: transport,
    );
    final events = await client
        .streamTurn(
          const ModelRequest(
            system: 'نظام',
            history: [Turn('user', 'مرحباً')],
            tools: agentTools,
          ),
        )
        .toList();
    expect((events.single as TextDelta).text, 'سلام');
    expect(transport.headers?['x-goog-api-key'], 'test-key');
    expect(transport.url.toString(), isNot(contains('test-key')));
    expect(transport.sentBody, contains('functionDeclarations'));
  });

  test('الوضع المجاني بث Pollinations وتصريح يسميه', () async {
    final transport = FakeTransport(
      200,
      'data: {"choices":[{"delta":{"content":"أهلاً"}}]}\n'
      'data: [DONE]\n',
    );
    final events = await FreeClient(transport: transport)
        .streamTurn(
          const ModelRequest(
            system: 'نظام',
            history: [Turn('user', 'مرحباً')],
            tools: [],
          ),
        )
        .toList();
    expect((events.single as TextDelta).text, 'أهلاً');
    expect(transport.url.toString(), contains('pollinations'));
    expect(const ModelSettings().privacyNote, contains('Pollinations'));
    expect(
      const ModelSettings(mode: ModelMode.gemini, apiKey: 'k').privacyNote,
      contains('Google Gemini'),
    );
  });

  test('حلقة الوكيل: موافقة تحفظ، وذاكرة ذات صلة في النظام', () async {
    final memory = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await memory.add('أحب القهوة العربية');
    await memory.add('اجتماعي الخميس');
    final client = ScriptedClient([
      [
        const ToolCall('remember', {'fact': 'أفضل الشاي أحياناً'}),
      ],
      [const TextDelta('حفظته.')],
    ]);
    final agent = AgentService(
      client: client,
      memory: memory,
      approve: (name, args) async => true,
    );
    final text = await agent
        .reply(const [Turn('user', 'قهوتي؟ واحفظ أني أفضل الشاي أحياناً')])
        .join();
    expect(text, 'حفظته.');
    expect(await memory.load(), contains('أفضل الشاي أحياناً'));
    expect(client.requests.first.system, contains('أحب القهوة العربية'));
    expect(client.requests.first.system, isNot(contains('اجتماعي الخميس')));
    expect(client.requests.last.toolResults, hasLength(2));
  });

  test('حلقة الوكيل: الرفض لا يحفظ ويصل النموذج', () async {
    final memory = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    final client = ScriptedClient([
      [
        const ToolCall('remember', {'fact': 'سر'}),
      ],
      [const TextDelta('لن أحفظ.')],
    ]);
    final agent = AgentService(
      client: client,
      memory: memory,
      approve: (name, args) async => false,
    );
    await agent.reply(const [Turn('user', 'احفظ سراً')]).join();
    expect(await memory.load(), isEmpty);
    expect(
      jsonEncode(client.requests.last.toolResults),
      contains('declined'),
    );
  });

  testWidgets('محادثة تبث الرد وتصريح الخصوصية ظاهر، بلا شريط سفلي',
      (tester) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final memory = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await tester.pumpWidget(
      MaterialApp(
        home: ChatScreen(
          memory: memory,
          settingsStore: FakeSettings(const ModelSettings()),
          clientFor: (_) => ScriptedClient([
            [const TextDelta('أهلاً '), const TextDelta('بك.')],
          ]),
        ),
      ),
    );
    await tester.pump();
    expect(find.byKey(const Key('privacy-note')), findsOneWidget);
    expect(find.textContaining('Pollinations'), findsWidgets);
    expect(find.byType(BottomNavigationBar), findsNothing);
    await tester.enterText(find.byType(TextField), 'مرحباً');
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pumpAndSettle();
    expect(find.text('أهلاً بك.'), findsOneWidget);
  });
}

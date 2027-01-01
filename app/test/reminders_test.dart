import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:rafiq/agent/tools.dart';
import 'package:rafiq/chat/chat_screen.dart';
import 'package:rafiq/memory/memory_store.dart';
import 'package:rafiq/model/model_types.dart';
import 'package:rafiq/model/settings.dart';
import 'package:rafiq/model/transport.dart';
import 'package:rafiq/reminders/notifications.dart';
import 'package:rafiq/reminders/reminder.dart';
import 'package:rafiq/reminders/reminder_store.dart';
import 'package:rafiq/search/web_search.dart';
import 'package:rafiq/voice/voice_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

class FakeScheduler implements NotificationScheduler {
  final scheduled = <Reminder>[];
  bool daily = false;
  @override
  Future<ScheduleResult> schedule(Reminder reminder) async {
    scheduled.add(reminder);
    return const ScheduleResult(true);
  }

  @override
  Future<void> cancel(int id) async => scheduled.removeWhere((r) => r.id == id);
  @override
  Future<ScheduleResult> scheduleDailySummary() async {
    daily = true;
    return const ScheduleResult(true);
  }

  @override
  Future<void> cancelDailySummary() async => daily = false;
}

class FakeVoice implements VoiceService {
  @override
  Future<bool> available() async => true;
  @override
  Future<String?> listen() async => 'ذكرني بعد ساعة بالدواء';
  @override
  Future<bool> speak(String text) async => true;
  @override
  Future<void> stopSpeaking() async {}
}

class FakeSettings implements SettingsStore {
  @override
  Future<ModelSettings> load() async => const ModelSettings();
  @override
  Future<void> save(ModelSettings settings) async {}
}

class FakeGetTransport implements GetTransport {
  FakeGetTransport(this.body);
  final String body;
  Uri? url;
  @override
  Future<TransportResponse> get(
    Uri url, {
    required Map<String, String> headers,
  }) async {
    this.url = url;
    return TransportResponse(200, Stream.value(utf8.encode(body)));
  }
}

void main() {
  final now = DateTime(2027, 1, 1, 20, 0);

  test('تحليل ذكرني نسبياً ومطلقاً وأرقاماً عربية', () {
    final rel = parseReminderCommand('ذكرني بعد ٣٠ دقيقة بالدواء', now: now);
    expect(rel?.text, 'الدواء');
    expect(rel?.due, now.add(const Duration(minutes: 30)));
    final abs = parseReminderCommand('ذكرني غداً الساعة 9 بالاجتماع', now: now);
    expect(abs?.due, DateTime(2027, 1, 2, 9));
    final evening = parseReminderCommand(
      'ذكرني الساعة 8 مساءً بالمكالمة',
      now: now,
    );
    // 20:00 مرت، فينتقل لغداً لا للماضي.
    expect(evening?.due, DateTime(2027, 1, 2, 20));
    expect(parseReminderCommand('مرحباً', now: now), isNull);
    expect(
      () => parseReminderCommand('ذكرني بالدواء', now: now),
      throwsFormatException,
    );
  });

  test('تذكيرات مشفرة وسجل فاسد لا يمسح الباقي', () async {
    final keys = FakeKeys();
    final blobs = FakeBlobs();
    final store = ReminderStore(keys: keys, blobs: blobs);
    await store.add('الدواء', now.add(const Duration(hours: 1)));
    expect(blobs.value, isNot(contains('الدواء')));
    final loaded = await ReminderStore(keys: keys, blobs: blobs).load();
    expect(loaded.single.text, 'الدواء');
    expect(Reminder.fromJson({'id': 'x'}), isNull);
  });

  test('ملخص يومي من الجهاز بلا اختراع', () {
    final summary = buildDailySummary(
      reminders: [
        Reminder(id: 1, text: 'قديم', due: DateTime(2026, 12, 31, 9)),
        Reminder(id: 2, text: 'اليوم', due: DateTime(2027, 1, 1, 21)),
        Reminder(id: 3, text: 'قادم', due: DateTime(2027, 1, 3, 9)),
      ],
      memoryCount: 4,
      now: now,
    );
    expect(summary, contains('متأخر (1)'));
    expect(summary, contains('اليوم (1)'));
    expect(summary, contains('القادم: قادم'));
    expect(summary, contains('4 معلومة'));
  });

  test('بحث ويب بمصادر آمنة ولا إجابة تعني قول ذلك', () async {
    final transport = FakeGetTransport(
      jsonEncode({
        'AbstractText': 'الرياض عاصمة السعودية.',
        'AbstractSource': 'Wikipedia',
        'AbstractURL': 'https://ar.wikipedia.org/wiki/الرياض',
        'RelatedTopics': [
          {'Text': 'شرير', 'FirstURL': 'javascript:alert(1)'},
          {'Text': 'مصدر', 'FirstURL': 'https://example.com/a'},
        ],
      }),
    );
    final result = await WebSearch(transport).search('عاصمة السعودية');
    expect(transport.url?.host, 'api.duckduckgo.com');
    expect(result.answer, contains('الرياض'));
    expect(result.sources.length, 2);
    expect(result.display, contains('المصادر:'));
    final empty = parseDuckDuckGo(const {});
    expect(empty.answer, contains('لا إجابة فورية'));
  });

  test('أدوات التذكير والبحث بموافقة والرفض لا ينفذ', () async {
    final memory = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    final reminders = ReminderStore(keys: FakeKeys(), blobs: FakeBlobs());
    SharedPreferences.setMockInitialValues({});
    final scheduler = FakeScheduler();
    var approve = false;
    final executor = ToolExecutor(
      memory: memory,
      approve: (name, args) async => approve,
      reminders: reminders,
      scheduler: scheduler,
      search: WebSearch(FakeGetTransport('{"AbstractText":"جواب"}')),
    );
    expect(toolNeedsApproval('add_reminder'), isTrue);
    expect(toolNeedsApproval('web_search'), isTrue);
    expect(toolNeedsApproval('list_reminders'), isFalse);
    final declined = await executor.run('add_reminder', {
      'text': 'الدواء',
      'due_iso': now.add(const Duration(days: 3650)).toIso8601String(),
    });
    expect(declined['declined'], isTrue);
    expect(await reminders.load(), isEmpty);
    approve = true;
    final saved = await executor.run('add_reminder', {
      'text': 'الدواء',
      'due_iso': DateTime.now().add(const Duration(hours: 2)).toIso8601String(),
    });
    expect(saved['notification_scheduled'], isTrue);
    expect(scheduler.scheduled.single.text, 'الدواء');
    final found = await executor.run('web_search', {'query': 'سؤال'});
    expect(found['answer'], 'جواب');
  });

  testWidgets('أمر ذكرني يجدول وملخص وصوت يملأ ولا يرسل وبلا شريط سفلي', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final scheduler = FakeScheduler();
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: ChatScreen(
            memory: MemoryStore(keys: FakeKeys(), blobs: FakeBlobs()),
            reminderStore: ReminderStore(keys: FakeKeys(), blobs: FakeBlobs()),
            scheduler: scheduler,
            settingsStore: FakeSettings(),
            voice: FakeVoice(),
            clientFor: (_) => _NeverClient(),
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.enterText(
      find.byType(TextField),
      'ذكرني بعد 30 دقيقة بالدواء',
    );
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pump();
    await tester.pumpAndSettle();
    expect(scheduler.scheduled.single.text, 'الدواء');
    expect(find.textContaining('بإشعار نظام'), findsOneWidget);
    expect(find.byType(BottomNavigationBar), findsNothing);
    expect(find.byType(NavigationBar), findsNothing);

    await tester.tap(find.byKey(const Key('mic-button')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller?.text, 'ذكرني بعد ساعة بالدواء');
    // ملأ الخانة فقط: لا تذكير ثانٍ قبل زر الإرسال.
    expect(scheduler.scheduled.length, 1);
  });
}

class _NeverClient implements ModelClient {
  @override
  Stream<ModelEvent> streamTurn(ModelRequest request) =>
      throw StateError('لا نموذج في هذا الاختبار');
}

import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq/chat/chat_screen.dart';
import 'package:rafiq/main.dart';
import 'package:rafiq/memory/memory_store.dart';
import 'package:rafiq/model/model_types.dart';
import 'package:rafiq/model/settings.dart';
import 'package:rafiq/reminders/notifications.dart';
import 'package:rafiq/reminders/reminder_store.dart';
import 'package:rafiq/voice/voice_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeScheduler implements NotificationScheduler {
  @override
  Future<ScheduleResult> schedule(r) async => const ScheduleResult(true);
  @override
  Future<void> cancel(int id) async {}
  @override
  Future<ScheduleResult> scheduleDailySummary() async =>
      const ScheduleResult(true);
  @override
  Future<void> cancelDailySummary() async {}
}

class FakeVoice implements VoiceService {
  @override
  Future<bool> available() async => true;
  @override
  Future<String?> listen() async => null;
  @override
  Future<bool> speak(String text) async => true;
  @override
  Future<void> stopSpeaking() async {}
}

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

class FakeSettings implements SettingsStore {
  @override
  Future<ModelSettings> load() async => const ModelSettings();
  @override
  Future<void> save(ModelSettings settings) async {}
}

class PreviewClient implements ModelClient {
  @override
  Stream<ModelEvent> streamTurn(ModelRequest request) async* {
    yield const TextDelta('أهلاً بك. ذاكرتك بحثتها قبل الرد، ');
    yield const TextDelta('ولن أحفظ أو أحذف شيئاً بلا موافقتك.');
  }
}

Future<void> loadArabicFont() async {
  final loader = FontLoader('NotoSansArabic');
  for (final path in [
    '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf',
    '/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf',
  ]) {
    final file = File(path);
    if (file.existsSync()) {
      loader.addFont(
        Future.value(ByteData.sublistView(file.readAsBytesSync())),
      );
    }
  }
  await loader.load();
  final icons = FontLoader('MaterialIcons');
  final iconFile = File(
    '/home/hatch/workspace/tools/flutter/bin/cache/artifacts/'
    'material_fonts/MaterialIcons-Regular.otf',
  );
  if (iconFile.existsSync()) {
    icons.addFont(
      Future.value(ByteData.sublistView(iconFile.readAsBytesSync())),
    );
    await icons.load();
  }
}

Widget themed(Widget home) => MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        fontFamily: 'NotoSansArabic',
        fontFamilyFallback: const ['Roboto'],
        scaffoldBackgroundColor: const Color(0xFF0A0C12),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF38BDF8),
          secondary: Color(0xFF818CF8),
          surface: Color(0xFF141926),
        ),
      ),
      locale: const Locale('ar'),
      home: Directionality(textDirection: TextDirection.rtl, child: home),
    );

void main() {
  // معاينات ذهبية محلية: تعتمد خط نظام وملفات previews غير المرفوعة،
  // فلا تعمل في CI. تشغيلها صريح: RAFIQ_GOLDENS=1 flutter test.
  final hasFont = File(
    '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf',
  ).existsSync();
  final runGoldens =
      Platform.environment['RAFIQ_GOLDENS'] == '1' && hasFont;
  setUpAll(() async { if (hasFont) await loadArabicFont(); });

  Future<void> phone(WidgetTester tester, Widget widget) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(widget);
    await tester.pump(const Duration(milliseconds: 700));
  }

  testWidgets('preview welcome', skip: !runGoldens, (tester) async {
    await phone(tester, themed(const ChatScreen()));
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/welcome.png'),
    );
  });

  testWidgets('preview chat', skip: !runGoldens, (tester) async {
    await phone(
      tester,
      themed(
        const ChatScreen(
          initialMessages: [
            ChatMessage('احفظ: أحب القهوة العربية', fromUser: true),
            ChatMessage(
              'حفظته في ذاكرتك المشفرة على هذا الجهاز.',
              fromUser: false,
            ),
            ChatMessage('ماذا تتذكر عني؟', fromUser: true),
          ],
        ),
      ),
    );
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/chat.png'),
    );
  });

  testWidgets('preview drawer', skip: !runGoldens, (tester) async {
    final store = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await store.add('أحب القهوة العربية');
    await phone(tester, themed(ChatScreen(memory: store)));
    await tester.tap(find.byIcon(Icons.menu));
    await tester.pumpAndSettle();
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/drawer.png'),
    );
  });

  testWidgets('preview approval', skip: !runGoldens, (tester) async {
    final store = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await phone(tester, themed(ChatScreen(memory: store)));
    await tester.enterText(find.byType(TextField), 'احفظ: اجتماعي الخميس');
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byKey(const Key('approval-card')), findsOneWidget);
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('../previews/approval.png'),
    );
  });

  testWidgets('preview model settings', skip: !runGoldens, (tester) async {
    final store = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await phone(
      tester,
      themed(ChatScreen(memory: store, settingsStore: FakeSettings())),
    );
    await tester.tap(find.byIcon(Icons.menu));
    await tester.pumpAndSettle();
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/model-settings.png'),
    );
  });

  testWidgets('preview streaming', skip: !runGoldens, (tester) async {
    final store = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await phone(
      tester,
      themed(
        ChatScreen(
          memory: store,
          settingsStore: FakeSettings(),
          clientFor: (_) => PreviewClient(),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField), 'مرحباً رفيق');
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pumpAndSettle();
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/streaming.png'),
    );
  });

  testWidgets('preview reminders drawer', skip: !runGoldens, (tester) async {
    SharedPreferences.setMockInitialValues({});
    final reminders =
        ReminderStore(keys: FakeKeys(), blobs: FakeBlobs());
    await reminders.add(
      'الدواء',
      DateTime.now().add(const Duration(hours: 2)),
    );
    await reminders.add(
      'اجتماع الفريق',
      DateTime.now().add(const Duration(days: 1)),
    );
    await phone(
      tester,
      themed(
        ChatScreen(
          memory: MemoryStore(keys: FakeKeys(), blobs: FakeBlobs()),
          reminderStore: reminders,
          scheduler: FakeScheduler(),
          settingsStore: FakeSettings(),
          voice: FakeVoice(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.menu));
    await tester.pumpAndSettle();
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/reminders-drawer.png'),
    );
  });

  testWidgets('preview summary search chat', skip: !runGoldens, (tester) async {
    SharedPreferences.setMockInitialValues({});
    await phone(
      tester,
      themed(
        ChatScreen(
          memory: MemoryStore(keys: FakeKeys(), blobs: FakeBlobs()),
          reminderStore:
              ReminderStore(keys: FakeKeys(), blobs: FakeBlobs()),
          scheduler: FakeScheduler(),
          settingsStore: FakeSettings(),
          voice: FakeVoice(),
          initialMessages: const [
            ChatMessage('ذكرني بعد 30 دقيقة بالدواء', fromUser: true),
            ChatMessage(
              'ذكّرتك: الدواء اليوم بإشعار نظام.',
              fromUser: false,
            ),
            ChatMessage('ابحث عن عاصمة السعودية', fromUser: true),
            ChatMessage(
              'الرياض عاصمة السعودية.\n\nالمصادر:\n'
              '- Wikipedia\n  https://ar.wikipedia.org/wiki/الرياض',
              fromUser: false,
            ),
          ],
        ),
      ),
    );
    await tester.pumpAndSettle();
    await expectLater(
      find.byType(ChatScreen),
      matchesGoldenFile('../previews/reminders-chat.png'),
    );
  });

  testWidgets('app boots', (tester) async {
    await phone(tester, const RafiqApp());
    expect(find.text('رفيق'), findsWidgets);
  });
}

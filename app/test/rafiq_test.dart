import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq/chat/approval.dart';
import 'package:rafiq/chat/chat_screen.dart';
import 'package:rafiq/main.dart';
import 'package:rafiq/memory/memory_store.dart';
import 'package:rafiq/chat/ui_widgets.dart';
import 'package:rafiq/theme.dart';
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

void main() {
  test('ميزانية البكسل: لا دائرة وسطى وفقاعة بحد مقاس', () {
    expect(PixelBudget.bubbleWidth(const Size(392, 848)), closeTo(337.12, 0.01));
    expect(PixelBudget.bubbleWidth(const Size(1200, 900)), 520);
    expect(PixelBudget.headerHeight, 64);
    expect(PixelBudget.composerMaxWidth, 560);
    expect(PixelBudget.touchTarget, greaterThanOrEqualTo(48));
  });

  test('تصنيف الموافقة والأوامر العربية', () {
    expect(needsApproval(AgentAction.saveMemory), isTrue);
    expect(needsApproval(AgentAction.deleteMemory), isTrue);
    expect(needsApproval(AgentAction.openLink), isTrue);
    expect(needsApproval(AgentAction.readOnly), isFalse);
    expect(parseCommand('احفظ: اسمي راشد'), isA<SaveCommand>());
    expect(parseCommand('انسَ: اسمي راشد'), isA<ForgetCommand>());
    expect(parseCommand('مرحباً'), isNull);
    expect(parseCommand('احفظ:'), isNull);
  });

  test('الذاكرة مشفرة: لا نص صريح في المخزن، والعبث يُرفض', () async {
    final keys = FakeKeys();
    final blobs = FakeBlobs();
    final store = MemoryStore(keys: keys, blobs: blobs);
    await store.add('سرّي جداً');
    expect(blobs.value, isNotNull);
    expect(blobs.value, isNot(contains('سرّي')));
    expect(latin1.decode(base64Decode(blobs.value!)), isNot(contains('سرّي')));
    expect(keys.value, hasLength(32));

    final reopened = MemoryStore(keys: keys, blobs: blobs);
    expect(await reopened.load(), ['سرّي جداً']);
    expect(await reopened.remove('سرّي جداً'), isTrue);
    expect(await MemoryStore(keys: keys, blobs: blobs).load(), isEmpty);

    final tampered = FakeBlobs()
      ..value = base64Encode(
        base64Decode(blobs.value!).map((b) => b ^ 1).toList(),
      );
    expect(
      () => MemoryStore(keys: keys, blobs: tampered).load(),
      throwsA(anything),
    );
  });

  testWidgets('هاتف 392×848: محادثة وبطاقة فقط، بلا شريط سفلي',
      (tester) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const RafiqApp());
    await tester.pump();

    expect(find.byType(BottomNavigationBar), findsNothing);
    expect(find.byType(NavigationBar), findsNothing);
    expect(find.text('رفيق'), findsWidgets);
    expect(find.text('كيف يمكنني مساعدتك؟'), findsOneWidget);

    expect(find.byKey(const Key('orb')), findsNothing);
    expect(find.text('أهلاً، أنا رفيق'), findsOneWidget);
    final composer = tester.getSize(find.byKey(const Key('composer')));
    expect(composer.width, lessThanOrEqualTo(560));
    expect(composer.height, lessThan(120));
  });

  testWidgets('بطاقة الموافقة: الرفض لا يحفظ والقبول يحفظ', (tester) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final store = MemoryStore(keys: FakeKeys(), blobs: FakeBlobs());
    await tester.pumpWidget(
      MaterialApp(home: ChatScreen(memory: store)),
    );
    await tester.pump();

    await tester.enterText(find.byType(TextField), 'احفظ: أحب القهوة');
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('approval-card')), findsOneWidget);
    expect(find.textContaining('أحب القهوة'), findsWidgets);
    await tester.tap(find.text('لا، ألغِ'));
    await tester.pumpAndSettle();
    expect(await store.load(), isEmpty);
    expect(find.text('لم أحفظ شيئاً.'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'احفظ: أحب القهوة');
    await tester.tap(find.byIcon(Icons.arrow_upward));
    await tester.pumpAndSettle();
    await tester.tap(find.text('نعم، نفّذ'));
    await tester.pumpAndSettle();
    expect(await store.load(), ['أحب القهوة']);
  });

  testWidgets('الاقتراح يملأ خانة الكتابة ولا يرسل', (tester) async {
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const RafiqApp());
    await tester.pump();
    await tester.tap(find.text('ملخص اليوم'));
    await tester.pump();
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller!.text, 'ملخص اليوم');
    expect(find.text('أهلاً، أنا رفيق'), findsOneWidget);
  });

  testWidgets('الأفاتارات في الأعلى والاختيار يُحفظ', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(392, 848);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const RafiqApp());
    await tester.pump();
    expect(rafiqAvatarChoices.length, greaterThanOrEqualTo(8));
    expect(find.byKey(const Key('avatar-choice-2')), findsOneWidget);
    await tester.tap(find.byKey(const Key('avatar-choice-2')));
    await tester.pump();
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getInt('rafiq.avatar.v1'), 2);
    expect(find.byKey(const Key('header-avatar')), findsOneWidget);
  });
}

import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq/chat/approval.dart';
import 'package:rafiq/chat/chat_screen.dart';
import 'package:rafiq/main.dart';
import 'package:rafiq/memory/memory_store.dart';
import 'package:rafiq/theme.dart';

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
  test('ميزانية البكسل: كرة بحد 220 على هاتف 392×848', () {
    expect(PixelBudget.orbSize(const Size(392, 848)), closeTo(219.52, 0.01));
    expect(PixelBudget.orbSize(const Size(1200, 900)), 220);
    expect(PixelBudget.headerHeight, 60);
    expect(PixelBudget.composerMaxWidth, 560);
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

    final orb = tester.getSize(find.byKey(const Key('orb')));
    expect(orb.width, lessThanOrEqualTo(220));
    expect(orb.width, lessThan(392 * 0.6));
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
}

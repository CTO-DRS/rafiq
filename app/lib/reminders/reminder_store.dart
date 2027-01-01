import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../memory/memory_store.dart';
import 'reminder.dart';

class PrefsReminderBlobStore implements BlobStore {
  static const _name = 'rafiq.reminders.blob.v1';

  @override
  Future<String?> read() async =>
      (await SharedPreferences.getInstance()).getString(_name);

  @override
  Future<void> write(String blob) async =>
      (await SharedPreferences.getInstance()).setString(_name, blob);
}

/// تذكيرات مشفرة AES-256-GCM بنفس مفتاح الذاكرة في التخزين
/// الآمن. سجل فاسد واحد يُتخطى ولا يمسح الباقي، ونص مشفر
/// فاسد كله يرمي ليظهر الخطأ ولا يدعي الفراغ.
class ReminderStore {
  ReminderStore({KeyStore? keys, BlobStore? blobs})
    : _keys = keys ?? SecureKeyStore(),
      _blobs = blobs ?? PrefsReminderBlobStore();

  final KeyStore _keys;
  final BlobStore _blobs;
  final _algorithm = AesGcm.with256bits();
  List<Reminder>? _cache;

  Future<SecretKey> _key() async {
    final existing = await _keys.read();
    if (existing != null && existing.length == 32) {
      return SecretKey(existing);
    }
    final random = Random.secure();
    final fresh = List<int>.generate(32, (_) => random.nextInt(256));
    await _keys.write(fresh);
    return SecretKey(fresh);
  }

  Future<List<Reminder>> load() async {
    if (_cache != null) return List.unmodifiable(_cache!);
    final blob = await _blobs.read();
    if (blob == null || blob.isEmpty) return _cache = [];
    final box = SecretBox.fromConcatenation(
      base64Decode(blob),
      nonceLength: _algorithm.nonceLength,
      macLength: _algorithm.macAlgorithm.macLength,
    );
    final clear = await _algorithm.decrypt(box, secretKey: await _key());
    final decoded = jsonDecode(utf8.decode(clear));
    _cache = [for (final item in decoded as List) ?Reminder.fromJson(item)]
      ..sort((a, b) => a.due.compareTo(b.due));
    return List.unmodifiable(_cache!);
  }

  Future<void> _save(List<Reminder> items) async {
    final box = await _algorithm.encrypt(
      utf8.encode(jsonEncode([for (final r in items) r.toJson()])),
      secretKey: await _key(),
    );
    await _blobs.write(base64Encode(box.concatenation()));
    _cache = [...items]..sort((a, b) => a.due.compareTo(b.due));
  }

  Future<Reminder> add(String text, DateTime due) async {
    final items = List<Reminder>.of(await load());
    final id = items.fold(0, (max, r) => r.id > max ? r.id : max) + 1;
    final reminder = Reminder(id: id, text: text.trim(), due: due);
    items.add(reminder);
    await _save(items);
    return reminder;
  }

  Future<bool> remove(int id) async {
    final items = List<Reminder>.of(await load());
    final before = items.length;
    items.removeWhere((r) => r.id == id);
    if (items.length == before) return false;
    await _save(items);
    return true;
  }
}

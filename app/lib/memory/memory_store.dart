import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// مخزن مفتاح التشفير. في الإنتاج: تخزين النظام الآمن.
abstract interface class KeyStore {
  Future<List<int>?> read();
  Future<void> write(List<int> key);
}

/// مخزن النص المشفر. لا يرى النص الصريح أبداً.
abstract interface class BlobStore {
  Future<String?> read();
  Future<void> write(String blob);
}

class SecureKeyStore implements KeyStore {
  SecureKeyStore([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _storage;
  static const _name = 'rafiq.memory.key.v1';

  @override
  Future<List<int>?> read() async {
    final value = await _storage.read(key: _name);
    return value == null ? null : base64Decode(value);
  }

  @override
  Future<void> write(List<int> key) =>
      _storage.write(key: _name, value: base64Encode(key));
}

class PrefsBlobStore implements BlobStore {
  static const _name = 'rafiq.memory.blob.v1';

  @override
  Future<String?> read() async =>
      (await SharedPreferences.getInstance()).getString(_name);

  @override
  Future<void> write(String blob) async =>
      (await SharedPreferences.getInstance()).setString(_name, blob);
}

/// ذاكرة مشفرة على الجهاز: AES-256-GCM، مفتاح عشوائي في التخزين
/// الآمن، والنص المشفر وحده في التخزين العادي.
class MemoryStore {
  MemoryStore({KeyStore? keys, BlobStore? blobs})
      : _keys = keys ?? SecureKeyStore(),
        _blobs = blobs ?? PrefsBlobStore();

  final KeyStore _keys;
  final BlobStore _blobs;
  final _algorithm = AesGcm.with256bits();
  List<String>? _cache;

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

  Future<List<String>> load() async {
    if (_cache != null) return List.unmodifiable(_cache!);
    final blob = await _blobs.read();
    if (blob == null || blob.isEmpty) return _cache = [];
    try {
      final box = SecretBox.fromConcatenation(
        base64Decode(blob),
        nonceLength: _algorithm.nonceLength,
        macLength: _algorithm.macAlgorithm.macLength,
      );
      final clear = await _algorithm.decrypt(box, secretKey: await _key());
      final decoded = jsonDecode(utf8.decode(clear));
      _cache = [
        for (final item in decoded as List)
          if (item is String) item,
      ];
    } on Object {
      // نص مشفر فاسد لا يتحول إلى «لا ذاكرة» بصمت في الواجهة:
      // نرمي ليظهر الخطأ، ولا نمسح شيئاً.
      rethrow;
    }
    return List.unmodifiable(_cache!);
  }

  Future<void> _save(List<String> items) async {
    final box = await _algorithm.encrypt(
      utf8.encode(jsonEncode(items)),
      secretKey: await _key(),
    );
    await _blobs.write(base64Encode(box.concatenation()));
    _cache = List.of(items);
  }

  Future<void> add(String fact) async {
    final items = List<String>.of(await load());
    if (!items.contains(fact)) items.add(fact);
    await _save(items);
  }

  Future<bool> remove(String fact) async {
    final items = List<String>.of(await load());
    if (!items.remove(fact)) return false;
    await _save(items);
    return true;
  }
}

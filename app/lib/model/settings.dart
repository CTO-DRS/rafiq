import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum ModelMode { free, gemini }

/// إعدادات النموذج. المفتاح في تخزين النظام الآمن وحده،
/// والوضع واسم النموذج في التخزين العادي.
class ModelSettings {
  const ModelSettings({
    this.mode = ModelMode.free,
    this.apiKey = '',
    this.model = 'gemini-2.5-flash',
  });
  final ModelMode mode;
  final String apiKey;
  final String model;

  bool get isFree => mode == ModelMode.free || apiKey.trim().isEmpty;

  String get privacyNote => isFree
      ? 'الوضع المجاني: رسائلك وما يبحثه رفيق من ذاكرتك '
          'يمر عبر Pollinations، طرف ثالث بلا عقد خصوصية مع المشروع.'
      : 'بمفتاحك: رسائلك وما يبحثه رفيق من ذاكرتك '
          'يذهب إلى Google Gemini مباشرة من جهازك.';

  ModelSettings copyWith({ModelMode? mode, String? apiKey, String? model}) =>
      ModelSettings(
        mode: mode ?? this.mode,
        apiKey: apiKey ?? this.apiKey,
        model: model ?? this.model,
      );
}

abstract interface class SettingsStore {
  Future<ModelSettings> load();
  Future<void> save(ModelSettings settings);
}

class SecureSettingsStore implements SettingsStore {
  SecureSettingsStore([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _storage;
  static const _keyName = 'rafiq.gemini.key.v1';
  static const _modeName = 'rafiq.model.mode.v1';
  static const _modelName = 'rafiq.model.name.v1';

  @override
  Future<ModelSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    return ModelSettings(
      mode: prefs.getString(_modeName) == 'gemini'
          ? ModelMode.gemini
          : ModelMode.free,
      apiKey: await _storage.read(key: _keyName) ?? '',
      model: prefs.getString(_modelName) ?? 'gemini-2.5-flash',
    );
  }

  @override
  Future<void> save(ModelSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _modeName,
      settings.mode == ModelMode.gemini ? 'gemini' : 'free',
    );
    await prefs.setString(_modelName, settings.model);
    if (settings.apiKey.trim().isEmpty) {
      await _storage.delete(key: _keyName);
    } else {
      await _storage.write(key: _keyName, value: settings.apiKey.trim());
    }
  }
}

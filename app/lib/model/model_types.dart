/// أحداث بث النموذج: نص متدفق أو طلب أداة.
sealed class ModelEvent {
  const ModelEvent();
}

class TextDelta extends ModelEvent {
  const TextDelta(this.text);
  final String text;
}

class ToolCall extends ModelEvent {
  const ToolCall(this.name, this.args);
  final String name;
  final Map<String, Object?> args;
}

/// رسالة محادثة بصيغة محايدة عن المزود.
class Turn {
  const Turn(this.role, this.text);
  final String role; // user | model
  final String text;
}

/// طلب دور واحد: تعليمات نظام وتاريخ وأدوات متاحة.
class ModelRequest {
  const ModelRequest({
    required this.system,
    required this.history,
    required this.tools,
    this.toolResults = const [],
  });
  final String system;
  final List<Turn> history;
  final List<Map<String, Object?>> tools;

  /// نتائج أدوات الدور السابق بصيغة Gemini contents جاهزة.
  final List<Map<String, Object?>> toolResults;
}

abstract interface class ModelClient {
  Stream<ModelEvent> streamTurn(ModelRequest request);
}

class ModelException implements Exception {
  const ModelException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// ترجمة أخطاء المزود لرسالة عربية صادقة، بلا تسريب مفتاح.
String friendlyModelError(Object error) {
  final text = error.toString();
  if (text.contains('API_KEY_INVALID') || text.contains('API key not valid')) {
    return 'مفتاح Gemini غير صحيح. افتح القائمة الجانبية وتأكد منه.';
  }
  if (text.contains('429') || text.contains('free-busy')) {
    return 'النموذج مزدحم الآن. جرّب بعد لحظات.';
  }
  if (text.contains('SocketException') ||
      text.contains('Failed host lookup') ||
      text.contains('ClientException')) {
    return 'لا اتصال بالإنترنت الآن. رسالتك لم تصل النموذج.';
  }
  return 'تعذّر الرد الآن. جرّب مرة أخرى.';
}

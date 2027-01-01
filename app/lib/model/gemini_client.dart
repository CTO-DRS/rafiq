import 'dart:convert';

import 'model_types.dart';
import 'transport.dart';

/// Gemini بمفتاح المستخدم: بث SSE وأدوات functionDeclarations.
/// المفتاح في ترويسة x-goog-api-key، لا في الرابط ولا السجلات.
class GeminiClient implements ModelClient {
  GeminiClient({
    required this.apiKey,
    required this.model,
    HttpTransport? transport,
  }) : _transport = transport ?? LiveTransport();
  final String apiKey;
  final String model;
  final HttpTransport _transport;

  @override
  Stream<ModelEvent> streamTurn(ModelRequest request) async* {
    final contents = <Map<String, Object?>>[
      for (final turn in request.history)
        {
          'role': turn.role,
          'parts': [
            {'text': turn.text},
          ],
        },
      ...request.toolResults,
    ];
    final response = await _transport.post(
      Uri.parse(
        'https://generativelanguage.googleapis.com/v1beta/models/'
        '$model:streamGenerateContent?alt=sse',
      ),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: jsonEncode({
        'systemInstruction': {
          'parts': [
            {'text': request.system},
          ],
        },
        'contents': contents,
        if (request.tools.isNotEmpty)
          'tools': [
            {'functionDeclarations': request.tools},
          ],
        'generationConfig': {'temperature': 0.7},
      }),
    );
    if (response.statusCode != 200) {
      throw ModelException(await _errorText(response));
    }
    await for (final data in sseData(response.stream)) {
      yield* parseGeminiEvent(data);
    }
  }

  Future<String> _errorText(TransportResponse response) async {
    try {
      final decoded = jsonDecode(await response.readAll());
      final message = (decoded as Map)['error']?['message'];
      if (message is String) return message;
    } on Object {
      // جسم غير JSON: رقم الحالة يكفي.
    }
    return '${response.statusCode}';
  }
}

/// تحليل حدث SSE واحد من Gemini. أفكار النموذج لا تظهر للمستخدم.
Stream<ModelEvent> parseGeminiEvent(String data) async* {
  final Object? decoded;
  try {
    decoded = jsonDecode(data);
  } on Object {
    return;
  }
  if (decoded is! Map) return;
  final candidates = decoded['candidates'];
  if (candidates is! List || candidates.isEmpty) return;
  final parts = (candidates.first as Map)['content']?['parts'];
  if (parts is! List) return;
  for (final part in parts) {
    if (part is! Map) continue;
    final text = part['text'];
    if (text is String && text.isNotEmpty && part['thought'] != true) {
      yield TextDelta(text);
    }
    final call = part['functionCall'];
    if (call is Map && call['name'] is String) {
      final args = call['args'];
      yield ToolCall(
        call['name'] as String,
        args is Map
            ? args.map((key, value) => MapEntry('$key', value))
            : const {},
      );
    }
  }
}

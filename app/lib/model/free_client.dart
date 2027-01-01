import 'dart:convert';

import 'model_types.dart';
import 'transport.dart';

/// الوضع المجاني عبر Pollinations: محادثة بثاً بلا أدوات.
/// التصريح في الواجهة يسميه طرفاً ثالثاً قبل الإرسال.
class FreeClient implements ModelClient {
  FreeClient({HttpTransport? transport})
      : _transport = transport ?? LiveTransport();
  final HttpTransport _transport;

  @override
  Stream<ModelEvent> streamTurn(ModelRequest request) async* {
    final messages = [
      {'role': 'system', 'content': request.system},
      for (final turn in request.history)
        {
          'role': turn.role == 'model' ? 'assistant' : 'user',
          'content': turn.text,
        },
    ];
    TransportResponse? response;
    for (var attempt = 0; attempt < 3; attempt++) {
      response = await _transport.post(
        Uri.parse('https://text.pollinations.ai/openai'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'model': 'openai',
          'stream': true,
          'messages': messages,
        }),
      );
      if (response.statusCode != 429) break;
      await response.readAll();
      await Future<void>.delayed(Duration(seconds: 2 * (attempt + 1)));
    }
    if (response == null || response.statusCode != 200) {
      throw ModelException(
        response?.statusCode == 429
            ? 'free-busy'
            : 'free ${response?.statusCode}',
      );
    }
    await for (final data in sseData(response.stream)) {
      final text = parseFreeEvent(data);
      if (text != null && text.isNotEmpty) yield TextDelta(text);
    }
  }
}

/// نص دلتا واحد من بث Pollinations بصيغة OpenAI.
String? parseFreeEvent(String data) {
  try {
    final decoded = jsonDecode(data);
    if (decoded is! Map) return null;
    final choices = decoded['choices'];
    if (choices is! List || choices.isEmpty) return null;
    final content = (choices.first as Map)['delta']?['content'];
    return content is String ? content : null;
  } on Object {
    return null;
  }
}

import 'dart:convert';

import 'package:http/http.dart' as http;

/// نقل HTTP قابل للاستبدال في الاختبارات بلا شبكة.
abstract interface class HttpTransport {
  Future<TransportResponse> post(
    Uri url, {
    required Map<String, String> headers,
    required String body,
  });
}

/// نقل GET لبحث الويب، منفصل حتى لا ينكسر منفذو POST القائمون.
abstract interface class GetTransport {
  Future<TransportResponse> get(
    Uri url, {
    required Map<String, String> headers,
  });
}

class TransportResponse {
  const TransportResponse(this.statusCode, this.stream);
  final int statusCode;
  final Stream<List<int>> stream;

  Future<String> readAll() => stream.transform(utf8.decoder).join();
}

class LiveTransport implements HttpTransport, GetTransport {
  LiveTransport([http.Client? client]) : _client = client ?? http.Client();
  final http.Client _client;

  @override
  Future<TransportResponse> post(
    Uri url, {
    required Map<String, String> headers,
    required String body,
  }) async {
    final request = http.Request('POST', url)
      ..headers.addAll(headers)
      ..body = body;
    final response = await _client.send(request);
    return TransportResponse(response.statusCode, response.stream);
  }

  @override
  Future<TransportResponse> get(
    Uri url, {
    required Map<String, String> headers,
  }) async {
    final request = http.Request('GET', url)..headers.addAll(headers);
    final response = await _client.send(request);
    return TransportResponse(response.statusCode, response.stream);
  }
}

/// أسطر SSE: `data: {...}` فقط، و[DONE] تنهي.
Stream<String> sseData(Stream<List<int>> bytes) async* {
  await for (final line
      in bytes.transform(utf8.decoder).transform(const LineSplitter())) {
    final trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    final data = trimmed.substring(5).trim();
    if (data == '[DONE]') return;
    if (data.isNotEmpty) yield data;
  }
}

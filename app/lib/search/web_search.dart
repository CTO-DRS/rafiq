import 'dart:convert';

import '../model/transport.dart';

class SearchSource {
  const SearchSource(this.title, this.url);
  final String title;
  final String url;
}

class SearchResult {
  const SearchResult({required this.answer, required this.sources});
  final String answer;
  final List<SearchSource> sources;

  String get display {
    final buffer = StringBuffer(answer);
    if (sources.isNotEmpty) {
      buffer.write('\n\nالمصادر:');
      for (final source in sources) {
        buffer.write('\n- ${source.title}\n  ${source.url}');
      }
    }
    return buffer.toString();
  }
}

bool _safeUrl(String url) {
  final uri = Uri.tryParse(url);
  return uri != null && (uri.scheme == 'https' || uri.scheme == 'http');
}

/// بحث ويب سريع بلا مفتاح عبر DuckDuckGo Instant Answers.
/// الاستعلام وحده يغادر الجهاز، والمصادر تعود بروابطها كما هي.
/// لا إجابة فورية تعني قول ذلك، لا اختراع نتيجة.
class WebSearch {
  WebSearch([GetTransport? transport])
    : _transport = transport ?? LiveTransport();
  final GetTransport _transport;

  Future<SearchResult> search(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) throw const FormatException('استعلام فارغ.');
    final url = Uri.https('api.duckduckgo.com', '/', {
      'q': trimmed,
      'format': 'json',
      'no_html': '1',
      'skip_disambig': '1',
    });
    final response = await _transport.get(
      url,
      headers: const {'Accept': 'application/json'},
    );
    if (response.statusCode != 200) {
      throw StateError('بحث الويب رد ${response.statusCode}.');
    }
    final decoded = jsonDecode(await response.readAll());
    if (decoded is! Map) throw const FormatException('رد بحث غير مفهوم.');
    return parseDuckDuckGo(decoded.cast<String, Object?>());
  }
}

SearchResult parseDuckDuckGo(Map<String, Object?> json) {
  final abstract = '${json['AbstractText'] ?? ''}'.trim();
  final answer = '${json['Answer'] ?? ''}'.trim();
  final definition = '${json['Definition'] ?? ''}'.trim();
  final sources = <SearchSource>[];
  void addSource(String title, String url) {
    if (url.isNotEmpty && _safeUrl(url) && sources.length < 5) {
      sources.add(SearchSource(title.isEmpty ? url : title, url));
    }
  }

  addSource('${json['AbstractSource'] ?? ''}', '${json['AbstractURL'] ?? ''}');
  addSource(
    '${json['DefinitionSource'] ?? ''}',
    '${json['DefinitionURL'] ?? ''}',
  );
  final topics = json['RelatedTopics'];
  if (topics is List) {
    for (final topic in topics) {
      if (topic is Map) {
        addSource('${topic['Text'] ?? ''}', '${topic['FirstURL'] ?? ''}');
      }
    }
  }
  final text = [
    abstract,
    answer,
    definition,
  ].firstWhere((value) => value.isNotEmpty, orElse: () => '');
  return SearchResult(
    answer: text.isEmpty
        ? 'لا إجابة فورية لهذا الاستعلام في DuckDuckGo. '
              'جرّب صياغة أخرى، ولن أخترع نتيجة.'
        : text,
    sources: sources,
  );
}

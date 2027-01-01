/// بحث ذاكرة عربي: طيّ الهمزات والتشكيل والتطويل وة/ه وى/ي،
/// فيجد «الاعدادات» في «الإعدادات». يحقن الصلة فقط في النموذج.
String normalizeArabic(String text) {
  var out = text.toLowerCase();
  out = out.replaceAll(RegExp(r'[\u064B-\u0652\u0640]'), '');
  const folds = {
    'إ': 'ا', 'أ': 'ا', 'آ': 'ا', 'ٱ': 'ا',
    'ة': 'ه', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };
  folds.forEach((from, to) => out = out.replaceAll(from, to));
  return out;
}

String _stem(String token) {
  var stem = token;
  if (stem.startsWith('ال') && stem.length > 4) stem = stem.substring(2);
  if (stem.endsWith('ي') && stem.length > 3) {
    stem = stem.substring(0, stem.length - 1);
  }
  if (stem.endsWith('ه') && stem.length > 3) {
    stem = stem.substring(0, stem.length - 1);
  }
  return stem;
}

List<String> _tokens(String text) => normalizeArabic(text)
    .split(RegExp(r'[^a-z0-9\u0621-\u064A]+'))
    .where((token) => token.length > 2)
    .map(_stem)
    .toList();

/// أقرب الحقائق لرسالة المستخدم، بحد أقصى [limit]. بلا صلة: فارغ،
/// فلا تسافر الذاكرة كلها إلى النموذج في كل طلب.
List<String> searchMemory(
  List<String> facts,
  String query, {
  int limit = 5,
}) {
  final queryTokens = _tokens(query).toSet();
  if (queryTokens.isEmpty || facts.isEmpty) return const [];
  final scored = <(int, int, String)>[];
  for (var i = 0; i < facts.length; i++) {
    final factTokens = _tokens(facts[i]).toSet();
    var score = 0;
    for (final token in queryTokens) {
      if (factTokens.contains(token)) {
        score += 2;
      } else if (factTokens.any(
        (fact) => fact.contains(token) || token.contains(fact),
      )) {
        score += 1;
      }
    }
    if (score > 0) scored.add((score, i, facts[i]));
  }
  scored.sort((a, b) {
    final byScore = b.$1.compareTo(a.$1);
    return byScore != 0 ? byScore : a.$2.compareTo(b.$2);
  });
  return [for (final item in scored.take(limit)) item.$3];
}

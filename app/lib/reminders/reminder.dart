/// تذكير واحد: نص ووقت استحقاق. يُحفظ مشفراً على الجهاز.
class Reminder {
  const Reminder({required this.id, required this.text, required this.due});
  final int id;
  final String text;
  final DateTime due;

  Map<String, Object?> toJson() => {
    'id': id,
    'text': text,
    'due': due.toIso8601String(),
  };

  static Reminder? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final id = raw['id'];
    final text = raw['text'];
    final due = DateTime.tryParse('${raw['due'] ?? ''}');
    if (id is! int || text is! String || text.trim().isEmpty || due == null) {
      return null;
    }
    return Reminder(id: id, text: text, due: due);
  }
}

String _westernDigits(String text) {
  const eastern = '٠١٢٣٤٥٦٧٨٩';
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  final buffer = StringBuffer();
  for (final rune in text.runes) {
    final char = String.fromCharCode(rune);
    final e = eastern.indexOf(char);
    final p = persian.indexOf(char);
    buffer.write(e >= 0 ? '$e' : (p >= 0 ? '$p' : char));
  }
  return buffer.toString();
}

/// أمر «ذكرني» الصريح. يعيد null إن لم يكن أمر تذكير،
/// ويرمي [FormatException] برسالة عربية إن كان ناقصاً.
({String text, DateTime due})? parseReminderCommand(
  String raw, {
  DateTime? now,
}) {
  final text = _westernDigits(raw.trim());
  final match = RegExp(r'^ذك[ّ]?رني\s+').firstMatch(text);
  if (match == null) return null;
  var rest = text.substring(match.end).trim();
  final base = now ?? DateTime.now();

  // نسبي: «بعد 30 دقيقة بـ...» أو «بـ... بعد ساعة»
  final relative = RegExp(r'بعد\s+(\d+)?\s*(دقيقة|دقائق|ساعة|ساعات|يوم|أيام)')
      .firstMatch(rest);
  if (relative != null) {
    final amount = int.tryParse(relative.group(1) ?? '1') ?? 1;
    final unit = relative.group(2)!;
    final delta = switch (unit) {
      'دقيقة' || 'دقائق' => Duration(minutes: amount),
      'ساعة' || 'ساعات' => Duration(hours: amount),
      _ => Duration(days: amount),
    };
    if (delta.inMinutes < 1 || delta.inDays > 365) {
      throw const FormatException('مدة التذكير بين دقيقة وسنة.');
    }
    rest = (rest.substring(0, relative.start) + rest.substring(relative.end))
        .trim();
    return (text: _cleanText(rest), due: base.add(delta));
  }

  // مطلق: «غداً الساعة 9 بـ...» أو «اليوم الساعة 18:30 ...»
  final absolute = RegExp(
    r'(غداً|غدا|اليوم)?\s*الساعة\s+(\d{1,2})(?::(\d{2}))?\s*(صباحاً|صباحا|مساءً|مساء)?',
  ).firstMatch(rest);
  if (absolute != null) {
    var hour = int.parse(absolute.group(2)!);
    final minute = int.parse(absolute.group(3) ?? '0');
    final period = absolute.group(4);
    if (period != null && period.startsWith('مساء') && hour < 12) hour += 12;
    if (period != null && period.startsWith('صباح') && hour == 12) hour = 0;
    if (hour > 23 || minute > 59) {
      throw const FormatException(
        'وقت غير صحيح. مثال: ذكرني غداً الساعة 9 بالاجتماع',
      );
    }
    var due = DateTime(base.year, base.month, base.day, hour, minute);
    if (absolute.group(1) != null && absolute.group(1)!.startsWith('غد')) {
      due = due.add(const Duration(days: 1));
    } else if (!due.isAfter(base)) {
      due = due.add(const Duration(days: 1));
    }
    rest = (rest.substring(0, absolute.start) + rest.substring(absolute.end))
        .trim();
    return (text: _cleanText(rest), due: due);
  }

  throw const FormatException(
    'لم أفهم وقت التذكير. مثال: «ذكرني بعد 30 دقيقة بالدواء» '
    'أو «ذكرني غداً الساعة 9 بالاجتماع».',
  );
}

String _cleanText(String rest) {
  var text = rest.trim();
  for (final prefix in ['بأن ', 'بـ', 'ب']) {
    if (text.startsWith(prefix) && text.length > prefix.length) {
      text = text.substring(prefix.length).trim();
      break;
    }
  }
  if (text.isEmpty) {
    throw const FormatException('ما نص التذكير؟ مثال: ذكرني بعد ساعة بالدواء');
  }
  return text;
}

/// ملخص يومي من بيانات الجهاز وحدها: مستحق اليوم والمتأخر
/// والقادم. لا يخترع مهاماً ولا يقرأ تقويماً غير مربوط.
String buildDailySummary({
  required List<Reminder> reminders,
  required int memoryCount,
  DateTime? now,
}) {
  final base = now ?? DateTime.now();
  final today = DateTime(base.year, base.month, base.day);
  final tomorrow = today.add(const Duration(days: 1));
  final sorted = [...reminders]..sort((a, b) => a.due.compareTo(b.due));
  final overdue = sorted.where((r) => r.due.isBefore(today)).toList();
  final dueToday = sorted
      .where((r) => !r.due.isBefore(today) && r.due.isBefore(tomorrow))
      .toList();
  final upcoming = sorted.where((r) => !r.due.isBefore(tomorrow)).toList();

  String line(Reminder r) =>
      '- ${r.text} (${r.due.hour.toString().padLeft(2, '0')}:'
      '${r.due.minute.toString().padLeft(2, '0')})';

  final buffer = StringBuffer(
    'ملخص يومك ${today.year}/${today.month}/${today.day}',
  );
  if (dueToday.isEmpty && overdue.isEmpty) {
    buffer.write('\nلا تذكيرات مستحقة اليوم.');
  }
  if (overdue.isNotEmpty) {
    buffer.write(
      '\nمتأخر (${overdue.length}):\n${overdue.map(line).join('\n')}',
    );
  }
  if (dueToday.isNotEmpty) {
    buffer.write(
      '\nاليوم (${dueToday.length}):\n${dueToday.map(line).join('\n')}',
    );
  }
  if (upcoming.isNotEmpty) {
    final next = upcoming.first;
    buffer.write(
      '\nالقادم: ${next.text} في ${next.due.year}/${next.due.month}/${next.due.day}.',
    );
  }
  buffer.write('\nفي ذاكرتك المشفرة $memoryCount معلومة.');
  return buffer.toString();
}

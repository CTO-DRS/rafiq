import 'dart:math' as math;

/// حاسبة بمحلل: عمليات وأقواس وأس ودوال معروفة وأرقام عربية.
/// لا تنفيذ كود، واسم غير معروف يُرفض.
double calculate(String expression) {
  final normalized = expression
      .replaceAll('×', '*')
      .replaceAll('÷', '/')
      .replaceAll('−', '-')
      .replaceAllMapped(
        RegExp(r'[٠-٩]'),
        (match) => '${match.group(0)!.codeUnitAt(0) - 0x660}',
      );
  if (normalized.length > 200) {
    throw const FormatException('تعبير طويل جداً');
  }
  final parser = _Parser(normalized);
  final value = parser.parseExpression();
  parser.skipSpaces();
  if (!parser.atEnd) throw const FormatException('تعبير غير مفهوم');
  if (!value.isFinite) throw const FormatException('نتيجة غير منتهية');
  return value;
}

class _Parser {
  _Parser(this.text);
  final String text;
  int _pos = 0;
  int _depth = 0;

  bool get atEnd => _pos >= text.length;
  void skipSpaces() {
    while (!atEnd && text[_pos] == ' ') {
      _pos++;
    }
  }

  bool _eat(String char) {
    skipSpaces();
    if (!atEnd && text[_pos] == char) {
      _pos++;
      return true;
    }
    return false;
  }

  double parseExpression() {
    var value = _parseTerm();
    while (true) {
      if (_eat('+')) {
        value += _parseTerm();
      } else if (_eat('-')) {
        value -= _parseTerm();
      } else {
        return value;
      }
    }
  }

  double _parseTerm() {
    var value = _parseFactor();
    while (true) {
      if (_eat('*')) {
        value *= _parseFactor();
      } else if (_eat('/')) {
        final divisor = _parseFactor();
        if (divisor == 0) throw const FormatException('قسمة على صفر');
        value /= divisor;
      } else if (_eat('%')) {
        value %= _parseFactor();
      } else {
        return value;
      }
    }
  }

  double _parseFactor() {
    var value = _parseUnary();
    if (_eat('^')) value = math.pow(value, _parseFactor()).toDouble();
    return value;
  }

  double _parseUnary() {
    if (_eat('-')) return -_parseUnary();
    if (_eat('+')) return _parseUnary();
    return _parseAtom();
  }

  double _parseAtom() {
    skipSpaces();
    if (_eat('(')) {
      if (++_depth > 20) throw const FormatException('تداخل عميق');
      final value = parseExpression();
      _depth--;
      if (!_eat(')')) throw const FormatException('قوس ناقص');
      return value;
    }
    final number = RegExp(r'\d+(\.\d+)?').matchAsPrefix(text, _pos);
    if (number != null) {
      _pos = number.end;
      return double.parse(number.group(0)!);
    }
    final name = RegExp(r'[a-z]+').matchAsPrefix(text, _pos);
    if (name != null) {
      _pos = name.end;
      return _function(name.group(0)!);
    }
    throw const FormatException('تعبير غير مفهوم');
  }

  double _function(String name) {
    if (name == 'pi') return math.pi;
    if (name == 'e') return math.e;
    if (!_eat('(')) throw FormatException('دالة غير معروفة: $name');
    if (++_depth > 20) throw const FormatException('تداخل عميق');
    final arg = parseExpression();
    _depth--;
    if (!_eat(')')) throw const FormatException('قوس ناقص');
    return switch (name) {
      'sqrt' => arg < 0
          ? throw const FormatException('جذر عدد سالب')
          : math.sqrt(arg),
      'abs' => arg.abs(),
      'sin' => math.sin(arg),
      'cos' => math.cos(arg),
      'tan' => math.tan(arg),
      'log' => arg <= 0
          ? throw const FormatException('لوغاريتم غير صالح')
          : math.log(arg) / math.ln10,
      'ln' => arg <= 0
          ? throw const FormatException('لوغاريتم غير صالح')
          : math.log(arg),
      _ => throw FormatException('دالة غير معروفة: $name'),
    };
  }
}

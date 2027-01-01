import 'package:material_ui/material_ui.dart';

/// هوية رفيق: داكن أزرق وسماوي، كما في الويب الحالي.
/// لا دائرة وسطى؛ التدرج في الخلفية والبطاقات فقط.
abstract final class RafiqTheme {
  static const bg = Color(0xFF070A12);
  static const bg2 = Color(0xFF0B1120);
  static const surface = Color(0xFF121A2C);
  static const surface2 = Color(0xFF182238);
  static const line = Color(0xFF263452);
  static const accent = Color(0xFF38BDF8);
  static const accent2 = Color(0xFF818CF8);
  static const accent3 = Color(0xFF22D3EE);
  static const text = Color(0xFFF1F5F9);
  static const muted = Color(0xFF9DB0CC);

  static const brandGradient = LinearGradient(
    begin: AlignmentDirectional.topStart,
    end: AlignmentDirectional.bottomEnd,
    colors: [accent3, accent, accent2],
  );

  static const bubbleGradient = LinearGradient(
    begin: AlignmentDirectional.topStart,
    end: AlignmentDirectional.bottomEnd,
    colors: [Color(0xFF0E4A6E), Color(0xFF1E3A8A)],
  );

  static ThemeData dark() => ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: bg,
        colorScheme: const ColorScheme.dark(
          primary: accent,
          secondary: accent2,
          surface: surface,
          onSurface: text,
        ),
        textTheme: const TextTheme(
          headlineMedium: TextStyle(
            fontSize: 28,
            height: 1.35,
            fontWeight: FontWeight.w800,
            letterSpacing: -0.3,
          ),
          titleMedium: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          bodyMedium: TextStyle(fontSize: 15, height: 1.55),
          bodySmall: TextStyle(fontSize: 12.5, height: 1.5, color: muted),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: bg,
          foregroundColor: text,
          elevation: 0,
        ),
        drawerTheme: const DrawerThemeData(
          backgroundColor: bg2,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadiusDirectional.horizontal(
              end: Radius.circular(28),
            ),
          ),
        ),
        dialogTheme: DialogThemeData(
          backgroundColor: surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: line),
          ),
        ),
        listTileTheme: const ListTileThemeData(
          iconColor: accent,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.all(Radius.circular(16)),
          ),
        ),
        chipTheme: ChipThemeData(
          backgroundColor: surface2,
          side: const BorderSide(color: line),
          labelStyle: const TextStyle(color: text, fontSize: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(999),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: bg.withValues(alpha: 0.45),
          hintStyle: const TextStyle(color: muted),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: line),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: line),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: accent, width: 1.4),
          ),
        ),
        dividerTheme: const DividerThemeData(color: line, space: 24),
      );
}

/// حركة قصيرة، وتختفي مع تقليل الحركة في النظام.
abstract final class RafiqMotion {
  static const fast = Duration(milliseconds: 180);
  static const normal = Duration(milliseconds: 320);
  static const curve = Curves.easeOutCubic;

  static Duration of(BuildContext context, Duration value) =>
      MediaQuery.disableAnimationsOf(context) ? Duration.zero : value;
}

/// ميزانية بكسل الهاتف، مقاسة ومختبَرة. لا عنصر وسطي ضخم.
abstract final class PixelBudget {
  static const headerHeight = 64.0;
  static const avatarSize = 38.0;
  static const touchTarget = 48.0;
  static const composerMaxWidth = 560.0;
  static const composerMargin = 12.0;
  static const bubbleMaxWidth = 520.0;
  static const bubbleWidthFraction = 0.86;

  static double bubbleWidth(Size screen) {
    final byFraction = screen.width * bubbleWidthFraction;
    return byFraction < bubbleMaxWidth ? byFraction : bubbleMaxWidth;
  }
}

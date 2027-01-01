import 'package:material_ui/material_ui.dart';

/// هوية رفيق: داكن أزرق وسماوي، كما في الويب الحالي.
abstract final class RafiqTheme {
  static const bg = Color(0xFF0A0C12);
  static const surface = Color(0xFF141926);
  static const line = Color(0xFF26304A);
  static const accent = Color(0xFF38BDF8);
  static const accent2 = Color(0xFF818CF8);
  static const text = Color(0xFFF1F5F9);
  static const muted = Color(0xFF94A3B8);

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
        appBarTheme: const AppBarTheme(
          backgroundColor: bg,
          foregroundColor: text,
          elevation: 0,
        ),
        drawerTheme: const DrawerThemeData(backgroundColor: surface),
        dialogTheme: const DialogThemeData(backgroundColor: surface),
      );
}

/// ميزانية بكسل الهاتف، مقاسة ومختبَرة.
abstract final class PixelBudget {
  static const headerHeight = 60.0;
  static const avatarSize = 36.0;
  static const touchTarget = 48.0;
  static const composerMaxWidth = 560.0;
  static const composerMargin = 12.0;
  static const orbMax = 220.0;

  static double orbSize(Size screen) {
    final byWidth = screen.width * 0.56;
    final byHeight = screen.height * 0.30;
    var size = byWidth < byHeight ? byWidth : byHeight;
    if (size > orbMax) size = orbMax;
    return size;
  }
}

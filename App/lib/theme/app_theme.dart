import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';

export '../widgets/app_ui_components.dart';
export '../widgets/web_ui.dart';

/// ── NSYU Premium Design System — Foundation ─────────────────────────────────
/// Palette: White, deep forest green and emerald — shared with the web app tokens.
/// Built for commercial trust, high readability, and effortless non-technical use.
class AppColors {
  // Official Design Tokens — Emerald & Forest Green Palette (web: brand-600 #047857, brand-900 #064E3B)
  // Note: the `navy*` / `blue*` names are kept for backward compatibility; they hold the green brand tones.
  // Website (tailwind.config.js) scales — the single source of truth for both apps.
  static const brand50 = Color(0xFFECFDF5);
  static const brand100 = Color(0xFFD1FAE5);
  static const brand200 = Color(0xFFA7F3D0);
  static const brand300 = Color(0xFF6EE7B7);
  static const brand400 = Color(0xFF34D399);
  static const brand500 = Color(0xFF10B981);
  static const brand600 = Color(0xFF00845F); // web `brand` — buttons, active states, links
  static const brand700 = Color(0xFF006B4D);
  static const brand800 = Color(0xFF005B43);
  static const brand900 = Color(0xFF064E3B);
  static const brand950 = Color(0xFF03352A);
  static const forest = Color(0xFF0E2A23);     // web `navy-900` — headings, sidebar
  static const forest950 = Color(0xFF04211A);  // web `navy-950` — deepest surface
  static const forest800 = Color(0xFF163A31);
  static const forest700 = Color(0xFF1F4A3F);
  static const forest600 = Color(0xFF2C5D50);
  static const ink700 = Color(0xFF334155);
  static const ink600 = Color(0xFF475569);
  static const slate400 = Color(0xFF94A3B8);
  static const slate100 = Color(0xFFF1F5F9);

  static const navy900 = forest;           // headers, primary text on light, dark buttons
  static const navy700 = brand600;
  static const blue600 = brand600;         // accent, links, active states
  static const blue100 = brand100;         // soft surfaces, chips
  static const blue50 = brand50;           // soft surfaces, active pills
  static const bg = Color(0xFFF6F8F7);      // web `canvas`
  static const surface = Color(0xFFFFFFFF); // card surface
  static const border = Color(0xFFE4E9E7);  // web `border`
  static const textPrimary = Color(0xFF0F172A);
  static const textSecondary = Color(0xFF64748B);
  static const success = Color(0xFF16A34A);
  static const successBg = Color(0xFFDCFCE7);
  static const emerald = brand600;
  static const emeraldLight = Color(0xFFECFDF5);
  static const warning = Color(0xFFD97706);
  static const warningBg = Color(0xFFFEF3C7);
  static const danger = Color(0xFFDC2626);
  static const dangerBg = Color(0xFFFEE2E2);

  // Backward-compatible aliases
  static const deepNavy = navy900;
  static const navy = navy700;
  static const navy2 = brand700;
  static const steelBlue = emerald;
  static const skyBlue = Color(0xFF10B981);
  static const surfaceBlue = blue50;
  static const surfaceBlueLight = Color(0xFFF0FDF4);
  static const badgeBlue = blue100;

  static const silver = Color(0xFFCBD5E1);
  static const silverDark = textSecondary;

  static const billGreen = emerald;
  static const billGreenLight = emeraldLight;
  static const billGreenBorder = Color(0xFFA7F3D0);

  static const red = danger;
  static const redLight = dangerBg;
  static const redBorder = Color(0xFFFECACA);

  static const warningLight = warningBg;
  static const warningBorder = Color(0xFFFDE68A);

  static const card = surface;
  static const borderLight = Color(0xFFF1F5F9);
  static const text = textPrimary;
  static const muted = textSecondary;
}

/// Reusable gradients for headers, primary buttons, and highlight hero cards.
class AppGradients {
  static const primary = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF04211A), Color(0xFF064E3B), Color(0xFF00845F)],
    stops: [0.0, 0.55, 1.0],
  );

  static const deepNavy = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF04211A), Color(0xFF064E3B), Color(0xFF00845F)],
    stops: [0.0, 0.55, 1.0],
  );

  static const subtleBlue = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFECFDF5), Color(0xFFD1FAE5)],
  );

  static const success = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF059669), Color(0xFF10B981)],
  );

  static const accent = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFDC2626), Color(0xFFEF4444)],
  );
}

/// Consistent spacing scale across the app.
class AppSpacing {
  static const xxs = 4.0;
  static const xs = 8.0;
  static const sm = 16.0;
  static const md = 24.0;
  static const lg = 32.0;
  static const xl = 40.0;
}

/// Standardized card and container box decorations.
class AppDecorations {
  static BoxDecoration card({
    Color color = Colors.white,
    double radius = 16.0,
    Color borderColor = AppColors.border,
    double borderWidth = 1.0,
    double shadowOpacity = 0.04,
  }) {
    return BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(color: borderColor, width: borderWidth),
      boxShadow: shadowOpacity <= 0 ? null : AppShadows.card,
    );
  }

  static BoxDecoration badge({
    required Color bg,
    required Color border,
    double radius = 20.0,
  }) {
    return BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(color: border, width: 1.0),
    );
  }
}

/// Website box-shadow tokens (tailwind `shadow-*`), tinted with the forest ink.
class AppShadows {
  static const xs = [BoxShadow(color: Color(0x0D0F2A23), blurRadius: 2, offset: Offset(0, 1))];
  static const soft = [
    BoxShadow(color: Color(0x0A0F2A23), blurRadius: 2, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x0D0F2A23), blurRadius: 6, spreadRadius: -1, offset: Offset(0, 2)),
  ];
  static const card = [
    BoxShadow(color: Color(0x0A0F2A23), blurRadius: 2, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x1A0F2A23), blurRadius: 24, spreadRadius: -12, offset: Offset(0, 8)),
  ];
  static const lift = [
    BoxShadow(color: Color(0x0D0F2A23), blurRadius: 4, spreadRadius: -1, offset: Offset(0, 2)),
    BoxShadow(color: Color(0x380F2A23), blurRadius: 40, spreadRadius: -16, offset: Offset(0, 18)),
  ];
  static const pop = [BoxShadow(color: Color(0x5904211A), blurRadius: 60, spreadRadius: -20, offset: Offset(0, 24))];
  static const brand = [
    BoxShadow(color: Color(0x40006B4D), blurRadius: 2, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x8C00845F), blurRadius: 18, spreadRadius: -8, offset: Offset(0, 8)),
  ];
}

/// Website corner radii.
class AppRadius {
  static const sm = 8.0;    // rounded-lg (buttons, inputs on web)
  static const md = 12.0;   // rounded-xl
  static const card = 16.0; // rounded-card / rounded-2xl
  static const xl = 20.0;
  static const sheet = 24.0;
}

/// Typography hierarchy with clean weights and line heights.
class AppTextStyles {
  static const heading = TextStyle(
    fontSize: 22,
    fontWeight: FontWeight.w800,
    color: AppColors.forest,
    letterSpacing: -0.4,
    height: 1.2,
  );

  static const section = TextStyle(
    fontSize: 17,
    fontWeight: FontWeight.w700,
    color: AppColors.forest,
    letterSpacing: -0.2,
    height: 1.25,
  );

  static const body = TextStyle(
    fontSize: 15,
    fontWeight: FontWeight.w500,
    color: AppColors.text,
    height: 1.35,
  );

  static const subtitle = TextStyle(
    fontSize: 13.5,
    fontWeight: FontWeight.w600,
    color: AppColors.muted,
    height: 1.3,
  );

  static const hint = TextStyle(
    fontSize: 12,
    fontWeight: FontWeight.w500,
    color: AppColors.muted,
    height: 1.2,
  );

  static const currencyLarge = TextStyle(
    fontSize: 24,
    fontWeight: FontWeight.w800,
    color: AppColors.text,
    letterSpacing: -0.5,
  );

  static const currencyMedium = TextStyle(
    fontSize: 18,
    fontWeight: FontWeight.w700,
    color: AppColors.text,
  );
}

ThemeData buildAppTheme() => _buildTheme(Brightness.light);
ThemeData buildAppDarkTheme() => _buildTheme(Brightness.dark);

ThemeData _buildTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final bg = isDark ? const Color(0xFF0B1220) : AppColors.bg;
  final card = isDark ? const Color(0xFF141B2D) : AppColors.card;
  final border = isDark ? const Color(0xFF283248) : AppColors.border;
  final text = isDark ? const Color(0xFFE2E8F0) : AppColors.text;
  final muted = isDark ? const Color(0xFF94A3B8) : AppColors.muted;
  final primary = isDark ? const Color(0xFF34D399) : AppColors.emerald;
  const onPrimary = Colors.white;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    fontFamily: 'Roboto',
    materialTapTargetSize: MaterialTapTargetSize.padded,
    visualDensity: VisualDensity.adaptivePlatformDensity,
  );

  return base.copyWith(
    scaffoldBackgroundColor: bg,
    colorScheme: base.colorScheme.copyWith(
      brightness: brightness,
      primary: primary,
      onPrimary: onPrimary,
      secondary: AppColors.emerald,
      tertiary: AppColors.red,
      onTertiary: Colors.white,
      surface: card,
      onSurface: text,
      error: AppColors.red,
      onError: Colors.white,
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: FadeUpwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      },
    ),
    textTheme: base.textTheme
        .copyWith(
          headlineSmall: AppTextStyles.heading,
          titleLarge: AppTextStyles.section,
          bodyLarge: AppTextStyles.body,
          bodyMedium: AppTextStyles.subtitle,
          bodySmall: AppTextStyles.hint,
        )
        .apply(bodyColor: text, displayColor: text),
    appBarTheme: AppBarTheme(
      backgroundColor: isDark ? card : Colors.white,
      foregroundColor: isDark ? Colors.white : AppColors.forest,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: Border(bottom: BorderSide(color: border, width: 1)),
      centerTitle: false,
      iconTheme: IconThemeData(color: isDark ? Colors.white : AppColors.text, size: 22),
      titleTextStyle: TextStyle(
        color: isDark ? Colors.white : AppColors.forest,
        fontSize: 17.5,
        fontWeight: FontWeight.w800,
        letterSpacing: -0.3,
      ),
    ),
    cardTheme: CardThemeData(
      color: card,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: border, width: 1.0),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: primary,
        foregroundColor: onPrimary,
        disabledBackgroundColor: primary.withValues(alpha: 0.4),
        disabledForegroundColor: onPrimary.withValues(alpha: 0.7),
        elevation: 0,
        minimumSize: const Size(64, 48),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: 14,
        ),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5, letterSpacing: .2),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: primary,
        foregroundColor: onPrimary,
        minimumSize: const Size(64, 48),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 14),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5, letterSpacing: .2),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: primary,
        minimumSize: const Size(64, 48),
        side: BorderSide(color: primary, width: 1.2),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: 14,
        ),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: primary,
        minimumSize: const Size(48, 44),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        minimumSize: const Size(40, 40),
        foregroundColor: text,
      ),
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: AppColors.emerald,
      foregroundColor: Colors.white,
      elevation: 3,
      highlightElevation: 6,
    ),
    chipTheme: base.chipTheme.copyWith(
      backgroundColor: isDark ? const Color(0xFF1C2436) : const Color(0xFFF1F5F9),
      selectedColor: AppColors.brand50,
      checkmarkColor: AppColors.brand700,
      labelStyle: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: text),
      secondaryLabelStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.emerald),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: border),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: isDark ? const Color(0xFF1A2338) : Colors.white,
      hintStyle: TextStyle(color: muted, fontSize: 13.5),
      labelStyle: TextStyle(color: muted, fontSize: 13.5),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: 14,
        vertical: 14,
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.brand500, width: 1.6),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.red, width: 1.4),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: isDark ? const Color(0xFF1E293B) : AppColors.text,
      contentTextStyle: const TextStyle(color: Colors.white, fontSize: 13.5, fontWeight: FontWeight.w500),
      behavior: SnackBarBehavior.floating,
      elevation: 4,
      insetPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xs,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: card,
      surfaceTintColor: Colors.transparent,
      elevation: 6,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      titleTextStyle: TextStyle(color: text, fontSize: 17, fontWeight: FontWeight.w700),
      contentTextStyle: TextStyle(color: text, fontSize: 14, height: 1.4),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: card,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: card,
      indicatorColor: AppColors.brand50,
      surfaceTintColor: Colors.transparent,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.brand600),
    dividerTheme: DividerThemeData(
      color: border,
      thickness: 1,
      space: 1,
    ),
  );
}

/// Helper to show a consistent, modern success/error snackbar from anywhere in the app.
void showAppSnackBar(
  BuildContext context,
  String message, {
  bool isError = false,
  Duration duration = const Duration(seconds: 3),
}) {
  ScaffoldMessenger.of(context).hideCurrentSnackBar();
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      duration: duration,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      backgroundColor: isError ? AppColors.red : AppColors.billGreen,
      content: Row(
        children: [
          Icon(
            isError ? Icons.error_outline : Icons.check_circle_outline,
            color: Colors.white,
            size: 20,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 13.5),
            ),
          ),
        ],
      ),
    ),
  );
}

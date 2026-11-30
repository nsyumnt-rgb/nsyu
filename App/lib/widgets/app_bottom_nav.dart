import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../navigation/app_navigation.dart';
import '../navigation/app_tabs.dart';
import '../providers/auth_provider.dart';
import '../providers/visibility_provider.dart';
import '../theme/app_theme.dart';
import 'app_menu_drawer.dart';

/// Kept so existing screens that pass a mode keep compiling.
enum BottomNavMode {
  ledger,
  catalog,
}

/// Bottom navigation in the website sidebar's order:
/// Dashboard · Billing · Products · Orders · More.
///
/// Inside the root shell the shell draws one persistent bar, so a screen's own
/// [AppBottomNav] renders nothing there. On screens pushed on top (Inventory,
/// Customers & Khata, …) it shows the bar and jumps back to the chosen tab.
class AppBottomNav extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int>? onTap;
  final bool isMoreOpen;
  final BottomNavMode navMode;

  /// Set by the root shell for its own bar.
  final bool isShellBar;

  const AppBottomNav({
    super.key,
    required this.currentIndex,
    this.onTap,
    this.isMoreOpen = false,
    this.navMode = BottomNavMode.catalog,
    this.isShellBar = false,
  });

  @override
  Widget build(BuildContext context) {
    final shell = ShellScope.maybeOf(context);
    if (shell != null && !isShellBar) return const SizedBox.shrink();

    final auth = context.watch<AuthProvider>();
    final display = context.watch<VisibilityProvider>();
    final tabs = visibleTabs(auth, display.loaded ? display.settings : null);

    void go(int i) {
      if (onTap != null && shell != null) {
        onTap!(i);
      } else {
        AppNavigation.toTab(context, i);
      }
    }

    return DecoratedBox(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(top: BorderSide(color: AppColors.border, width: 1)),
        boxShadow: [BoxShadow(color: Color(0x0A0F2A23), blurRadius: 12, offset: Offset(0, -2))],
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: Row(
            children: [
              for (final t in tabs)
                Expanded(
                  child: _NavItem(
                    label: t.label,
                    icon: currentIndex == t.index && !isMoreOpen ? t.activeIcon : t.icon,
                    active: currentIndex == t.index && !isMoreOpen,
                    onTap: () => go(t.index),
                  ),
                ),
              Expanded(
                child: _NavItem(
                  label: 'More',
                  icon: Icons.menu_rounded,
                  active: isMoreOpen,
                  onTap: () => AppMenuDrawer.show(context),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool active;
  final VoidCallback onTap;

  const _NavItem({required this.label, required this.icon, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final color = active ? AppColors.brand700 : AppColors.textSecondary;
    return Semantics(
      selected: active,
      button: true,
      label: label,
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              curve: Curves.easeOutCubic,
              width: 52,
              height: 30,
              decoration: BoxDecoration(
                color: active ? AppColors.brand50 : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Icon(icon, size: 22, color: color),
            ),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                color: active ? AppColors.forest : AppColors.textSecondary,
                letterSpacing: -0.1,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

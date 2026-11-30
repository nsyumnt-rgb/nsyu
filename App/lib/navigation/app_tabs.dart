import 'package:flutter/material.dart';

import '../models/visibility_settings.dart';
import '../providers/auth_provider.dart';

/// The four bottom tabs, in the website sidebar's order. "More" (index 4)
/// opens the menu drawer instead of a tab.
class AppTab {
  static const dashboard = 0;
  static const billing = 1;
  static const products = 2;
  static const orders = 3;
  static const more = 4;
  static const count = 4;
}

class AppTabDef {
  final int index;
  final String label;
  final IconData icon;
  final IconData activeIcon;

  /// Permission section (same names the website sidebar checks).
  final String module;

  const AppTabDef(this.index, this.label, this.icon, this.activeIcon, this.module);
}

const appTabs = <AppTabDef>[
  AppTabDef(AppTab.dashboard, 'Dashboard', Icons.grid_view_outlined, Icons.grid_view_rounded, 'dashboard'),
  AppTabDef(AppTab.billing, 'Billing', Icons.bolt_outlined, Icons.bolt_rounded, 'billing'),
  AppTabDef(AppTab.products, 'Products', Icons.sell_outlined, Icons.sell_rounded, 'products'),
  AppTabDef(AppTab.orders, 'Orders', Icons.inventory_2_outlined, Icons.inventory_2_rounded, 'orders'),
];

/// A tab shows when the user may open its section and the shop's
/// "Display & Navigation" setting hasn't hidden it.
bool isTabVisible(AppTabDef tab, AuthProvider auth, VisibilitySettings? display) {
  if (!auth.canView(tab.module)) return false;
  if (display == null) return true;
  switch (tab.index) {
    case AppTab.dashboard:
      return display.navHome;
    case AppTab.billing:
      return display.navBills;
    case AppTab.products:
      return display.navCatalog;
    case AppTab.orders:
      return display.navOrders;
  }
  return true;
}

List<AppTabDef> visibleTabs(AuthProvider auth, VisibilitySettings? display) {
  final list = appTabs.where((t) => isTabVisible(t, auth, display)).toList();
  // Never leave the bar empty: fall back to the dashboard.
  return list.isEmpty ? [appTabs.first] : list;
}

/// Marks widgets that live inside the root shell's tabs. The shell draws the
/// one persistent bottom bar, so screens inside it don't draw their own.
class ShellScope extends InheritedWidget {
  final ValueChanged<int> goTo;
  final int currentIndex;

  const ShellScope({super.key, required this.goTo, required this.currentIndex, required super.child});

  static ShellScope? maybeOf(BuildContext context) => context.dependOnInheritedWidgetOfExactType<ShellScope>();

  @override
  bool updateShouldNotify(ShellScope oldWidget) => oldWidget.currentIndex != currentIndex;
}

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../features/ledger/screens/payment_reminders_screen.dart';
import '../navigation/app_navigation.dart';
import '../navigation/app_tabs.dart';
import '../providers/auth_provider.dart';
import '../providers/visibility_provider.dart';
import '../screens/about_app_screen.dart';
import '../screens/activity_log_screen.dart';
import '../screens/backup_restore_screen.dart';
import '../screens/business/categories_screen.dart';
import '../screens/business/purchases_screen.dart';
import '../screens/business/roles_screen.dart';
import '../screens/business/sender_settings_screen.dart';
import '../screens/business/shop_settings_screen.dart';
import '../screens/business/stock_screen.dart';
import '../screens/business/suppliers_screen.dart';
import '../screens/business/transfers_screen.dart';
import '../screens/business_info_screen.dart';
import '../screens/help_support_screen.dart';
import '../screens/inventory_screen.dart';
import '../screens/messaging/messaging_screen.dart';
import '../screens/portal/customer_portal_shell.dart';
import '../screens/profile_screen.dart';
import '../screens/reports_screen.dart';
import '../screens/shop_management_screen.dart';
import '../screens/staff_shop_picker_screen.dart';
import '../screens/visibility_settings_screen.dart';
import '../theme/app_theme.dart';
import 'more_menu_sheet.dart' show showMyPlanSheet;

/// The website's mobile sidebar, rebuilt natively: a white drawer that slides
/// in from the left with the shop badge on top, grouped sections, a green bar
/// on the active item and Settings/account at the bottom.
class AppMenuDrawer extends StatelessWidget {
  const AppMenuDrawer({super.key});

  static Future<void> show(BuildContext context) {
    return showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close menu',
      barrierColor: const Color(0x8004211A), // web `bg-navy-950/50`
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (_, __, ___) => const AppMenuDrawer(),
      transitionBuilder: (_, anim, __, child) {
        final curved = CurvedAnimation(parent: anim, curve: const Cubic(0.22, 1, 0.36, 1));
        return SlideTransition(
          position: Tween(begin: const Offset(-1, 0), end: Offset.zero).animate(curved),
          child: child,
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final display = context.watch<VisibilityProvider>();
    final settings = display.loaded ? display.settings : null;
    final current = AppNavigation.currentTabNotifier.value;
    final width = MediaQuery.of(context).size.width;

    bool tabOn(int index) => isTabVisible(appTabs[index], auth, settings);

    void open(Widget screen) {
      Navigator.of(context).pop();
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
    }

    void tab(int index) {
      Navigator.of(context).pop();
      AppNavigation.toTab(context, index);
    }

    final main = <_Item>[
      if (tabOn(AppTab.dashboard))
        _Item('Dashboard', Icons.grid_view_rounded, () => tab(AppTab.dashboard), active: current == AppTab.dashboard),
      if (auth.canView('billing'))
        _Item('POS Billing', Icons.bolt_rounded, () {
          Navigator.of(context).pop();
          AppNavigation.openCreateBill(context);
        }),
      if (tabOn(AppTab.billing))
        _Item('Bill / Order (Invoices)', Icons.description_outlined, () => tab(AppTab.billing), active: current == AppTab.billing),
      if (tabOn(AppTab.products))
        _Item('Products', Icons.sell_outlined, () => tab(AppTab.products), active: current == AppTab.products),
      if (tabOn(AppTab.ledger))
        _Item('Customers & Khata', Icons.people_alt_outlined, () => tab(AppTab.ledger), active: current == AppTab.ledger),
      if (tabOn(AppTab.ledger))
        _Item('Payment reminders', Icons.schedule_send_outlined, () => open(const PaymentRemindersScreen())),
      if (auth.canView('customers')) _Item('Messages', Icons.forum_outlined, () => open(const MessagingScreen())),
      if (tabOn(AppTab.orders))
        _Item('Orders', Icons.inventory_2_outlined, () => tab(AppTab.orders), active: current == AppTab.orders),
      if (auth.canView('reports')) _Item('Reports', Icons.bar_chart_rounded, () => open(const ReportsScreen())),
    ];

    final stock = <_Item>[
      if (auth.canView('inventory')) _Item('Inventory', Icons.warehouse_outlined, () => open(const InventoryScreen())),
      if (auth.canView('purchase')) _Item('Purchases', Icons.receipt_long_outlined, () => open(const PurchasesScreen())),
      if (auth.canView('suppliers')) _Item('Suppliers', Icons.local_shipping_outlined, () => open(const SuppliersScreen())),
      if (auth.canView('inventory')) _Item('Stock in / out', Icons.swap_vert_rounded, () => open(const StockScreen())),
      if (auth.canView('inventory')) _Item('Stock transfers', Icons.swap_horiz_rounded, () => open(const TransfersScreen())),
      if (auth.canView('products')) _Item('Categories', Icons.category_outlined, () => open(const CategoriesScreen())),
    ];

    final settingsItems = <_Item>[
      if (auth.canView('settings')) ...[
        _Item('Billing, tax & UPI', Icons.percent_rounded, () => open(const ShopSettingsScreen())),
        _Item('Communication setup', Icons.forward_to_inbox_outlined, () => open(const SenderSettingsScreen())),
      ],
      if (auth.canView('customers'))
        _Item('Auto reminders', Icons.notifications_active_outlined, () => open(const MessagingScreen(initialTab: 2))),
      if (auth.isOwner || auth.canView('role_permissions'))
        _Item('Staff roles', Icons.admin_panel_settings_outlined, () => open(const RolesScreen())),
      if (auth.isOwner) _Item('Shops & branches', Icons.store_mall_directory_outlined, () => open(const ShopManagementScreen())),
      if (auth.canView('settings')) ...[
        _Item('Business profile', Icons.storefront_outlined, () => open(const BusinessInfoScreen())),
        _Item('Display & navigation', Icons.tune_rounded, () => open(const VisibilitySettingsScreen())),
        _Item('Backup & restore', Icons.cloud_sync_outlined, () => open(const BackupRestoreScreen())),
      ],
      _Item('Activity log', Icons.history_rounded, () => open(const ActivityLogScreen())),
    ];

    final account = <_Item>[
      _Item('My profile', Icons.person_outline_rounded,
          () => open(ProfileScreen(onNavigate: (i) => AppNavigation.toTab(context, i)))),
      _Item('Customer view', Icons.storefront_rounded, () => open(const CustomerPortalShell())),
      _Item('Subscription & plan', Icons.workspace_premium_outlined, () {
        Navigator.of(context).pop();
        showMyPlanSheet(context);
      }),
      _Item('Help & support', Icons.headset_mic_outlined, () => open(const HelpSupportScreen())),
      _Item('About app', Icons.info_outline_rounded, () => open(const AboutAppScreen())),
    ];

    return Align(
      alignment: Alignment.centerLeft,
      child: Material(
        color: AppColors.surface,
        elevation: 0,
        child: Container(
          width: width * 0.85 > 320 ? 320 : width * 0.85,
          height: double.infinity,
          decoration: const BoxDecoration(color: AppColors.surface, boxShadow: AppShadows.pop),
          child: SafeArea(
            right: false,
            child: Column(
              children: [
                _Header(auth: auth),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                    children: [
                      _Section('Menu', main),
                      if (stock.isNotEmpty) _Section('Stock & purchasing', stock),
                      _Section('Settings', settingsItems),
                      _Section('Account', account),
                    ],
                  ),
                ),
                const Divider(height: 1),
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                  child: _ItemTile(
                    _Item('Sign out', Icons.logout_rounded, () => _signOut(context), danger: true),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _signOut(BuildContext context) async {
    final auth = context.read<AuthProvider>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign out?'),
        content: const Text('You will need to sign in again on this device.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (ok == true && context.mounted) {
      Navigator.of(context).pop();
      await auth.logout();
    }
  }
}

class _Header extends StatelessWidget {
  final AuthProvider auth;
  const _Header({required this.auth});

  @override
  Widget build(BuildContext context) {
    final name = auth.shopName.isNotEmpty ? auth.shopName : 'NSYU Business';
    final initial = name.trim().isEmpty ? 'N' : name.trim()[0].toUpperCase();
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 14),
      decoration: const BoxDecoration(
        gradient: LinearGradient(colors: [Color(0xCCECFDF5), Colors.white]), // web from-brand-50/80 to-white
        border: Border(bottom: BorderSide(color: AppColors.slate100)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  gradient: AppGradients.primary,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: AppShadows.brand,
                ),
                alignment: Alignment.center,
                child: Text(initial, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 15)),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: AppColors.forest)),
                    if (auth.shopCode.isNotEmpty)
                      Text(auth.shopCode,
                          style: const TextStyle(fontSize: 11, color: AppColors.slate400, fontFamily: 'monospace')),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Close menu',
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close_rounded, color: AppColors.slate400),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Flexible(
                child: Text(
                  auth.userName.isNotEmpty ? auth.userName : 'Signed in',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.ink600),
                ),
              ),
              const SizedBox(width: 8),
              Pill(auth.isOwner ? 'Owner' : auth.roleName, tone: Tone.brand),
              const Spacer(),
              if (auth.hasMultipleShops)
                TextButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const StaffShopPickerScreen(asSwitcher: true)),
                    );
                  },
                  icon: const Icon(Icons.swap_horiz_rounded, size: 16),
                  label: const Text('Switch'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Item {
  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final bool active;
  final bool danger;
  const _Item(this.label, this.icon, this.onTap, {this.active = false, this.danger = false});
}

class _Section extends StatelessWidget {
  final String title;
  final List<_Item> items;
  const _Section(this.title, this.items);

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
            child: Text(
              title.toUpperCase(),
              style: const TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w800,
                color: AppColors.slate400,
                letterSpacing: 1.1,
              ),
            ),
          ),
          for (final i in items) _ItemTile(i),
        ],
      ),
    );
  }
}

class _ItemTile extends StatelessWidget {
  final _Item item;
  const _ItemTile(this.item);

  @override
  Widget build(BuildContext context) {
    final fg = item.danger
        ? AppColors.danger
        : item.active
            ? AppColors.brand800
            : AppColors.ink600;
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Material(
        color: item.active ? AppColors.brand50 : Colors.transparent,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: item.onTap,
          borderRadius: BorderRadius.circular(10),
          child: SizedBox(
            height: 46,
            child: Row(
              children: [
                // Active marker, like the website's left bar
                AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  width: 3,
                  height: item.active ? 22 : 0,
                  decoration: const BoxDecoration(
                    color: AppColors.brand600,
                    borderRadius: BorderRadius.horizontal(right: Radius.circular(99)),
                  ),
                ),
                const SizedBox(width: 9),
                Icon(item.icon, size: 20, color: item.active ? AppColors.brand700 : fg),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    item.label,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: item.active ? FontWeight.w700 : FontWeight.w600,
                      color: fg,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

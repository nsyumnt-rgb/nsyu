import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../../config/supabase_config.dart';
import '../../../models/saved_order.dart';
import '../../../navigation/app_navigation.dart';
import '../../../providers/auth_provider.dart';
import '../../../providers/bills_provider.dart';
import '../../../providers/catalog_provider.dart';
import '../../../providers/customer_provider.dart';
import '../../../providers/notifications_provider.dart';
import '../../../providers/orders_provider.dart';
import '../../../providers/visibility_provider.dart';
import '../../../screens/business/categories_screen.dart';
import '../../../screens/notifications_screen.dart';
import '../../../screens/profile_screen.dart';
import '../../../screens/shop_management_screen.dart';
import '../../../services/business_service.dart';
import '../../../theme/app_theme.dart';
import '../../../widgets/app_menu_drawer.dart';
import '../../bills/screens/bill_screen.dart';

class HomeScreen extends StatefulWidget {
  final ValueChanged<int> onNavigate;

  const HomeScreen({super.key, required this.onNavigate});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  String _selectedPeriod = 'Last 7 Days';
  List<Map<String, dynamic>> _apiCategories = [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final billsProvider = context.read<BillsProvider>();
      final ordersProvider = context.read<OrdersProvider>();
      final catalogProvider = context.read<CatalogProvider>();
      final customerProvider = context.read<CustomerProvider>();
      if (!billsProvider.loaded) await billsProvider.load();
      if (!billsProvider.syncing) billsProvider.syncFromSupabase();
      if (!ordersProvider.loaded) await ordersProvider.load();
      if (!ordersProvider.syncing) ordersProvider.syncFromSupabase();
      if (catalogProvider.status == LoadStatus.idle) {
        catalogProvider.loadProducts();
      }
      if (!customerProvider.loaded) customerProvider.load();
      _loadUnreadNotifs();
      _loadCategories();
    });
  }

  Future<void> _loadUnreadNotifs() async {
    try {
      if (mounted) {
        context.read<NotificationsProvider>().fetchUnreadCount();
      }
    } catch (_) {}
  }

  Future<void> _loadCategories() async {
    try {
      final list = await BusinessService().categories();
      if (mounted) setState(() => _apiCategories = list);
    } catch (_) {}
  }

  bool _inPeriod(DateTime dt) {
    final now = DateTime.now();
    final startOfToday = DateTime(now.year, now.month, now.day);
    switch (_selectedPeriod) {
      case 'Today':
        return !dt.isBefore(startOfToday);
      case 'Last 7 Days':
        return !dt.isBefore(startOfToday.subtract(const Duration(days: 6)));
      case 'Last 30 Days':
        return !dt.isBefore(startOfToday.subtract(const Duration(days: 29)));
      default:
        return true;
    }
  }

  String _relativeTime(DateTime dt) {
    final diff = DateTime.now().difference(dt);
    if (diff.inSeconds < 60) return 'just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes} mins ago';
    if (diff.inHours < 24) return '${diff.inHours} hrs ago';
    if (diff.inDays < 7) return '${diff.inDays} days ago';
    return DateFormat('dd MMM').format(dt);
  }

  static String? _catImageUrl(Map<String, dynamic> c) {
    final raw = (c['image_url'] ?? c['imageUrl'])?.toString().trim() ?? '';
    if (raw.isEmpty) return null;
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return raw.startsWith('/') ? '$origin$raw' : '$origin/$raw';
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final visibility = context.watch<VisibilityProvider>();
    final bills = context.watch<BillsProvider>();
    final orders = context.watch<OrdersProvider>();
    final catalog = context.watch<CatalogProvider>();
    final customers = context.watch<CustomerProvider>();
    final notifs = context.watch<NotificationsProvider>();

    final canViewOutstanding = visibility.isBusinessInfoVisible('customer_outstanding', auth);
    final shopName = auth.shopName.isNotEmpty ? auth.shopName : 'NSYU Main Store';

    final periodOrders = orders.orders.where((o) => _inPeriod(o.date)).toList();
    final periodBills = bills.bills.where((b) => _inPeriod(b.date)).toList();
    final totalSales = periodBills.fold<double>(0, (s, b) => s + b.total) +
        periodOrders.where((o) => !o.isBilled && o.status.name != 'cancelled').fold<double>(0, (s, o) => s + o.total);

    final customersList = customers.customers.where((c) => !c.isSupplier).toList();
    final totalReceivable = customersList.fold<double>(0.0, (s, c) => s + (c.currentBalance > 0 ? c.currentBalance : 0.0));
    final totalDueBills = bills.bills.where((b) => !b.isPaid && b.due > 0).fold<double>(0.0, (s, b) => s + b.due);

    // 7-day Sales chart series
    final now = DateTime.now();
    final days = List<DateTime>.generate(7, (i) {
      final d = DateTime(now.year, now.month, now.day).subtract(Duration(days: 6 - i));
      return d;
    });
    final dayLabels = [for (final d in days) DateFormat('E').format(d)];
    final dayTotals = <double>[
      for (final d in days)
        bills.bills
                .where((b) => b.date.year == d.year && b.date.month == d.month && b.date.day == d.day)
                .fold<double>(0, (s, b) => s + b.total) +
            orders.orders
                .where((o) => !o.isBilled && o.date.year == d.year && o.date.month == d.month && o.date.day == d.day)
                .fold<double>(0, (s, o) => s + o.total),
    ];

    // Top Categories breakdown by product count or stock value
    final catCounts = <String, double>{};
    for (final p in catalog.products) {
      final c = p.category.trim().isNotEmpty ? p.category.trim() : 'Other';
      catCounts[c] = (catCounts[c] ?? 0) + 1;
    }
    final sortedCats = catCounts.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final totalCatSum = sortedCats.fold<double>(0, (s, e) => s + e.value);
    final topCats = <_DonutSlice>[];
    const donutPalette = [
      Color(0xFF2563EB),
      Color(0xFF10B981),
      Color(0xFF8B5CF6),
      Color(0xFFF59E0B),
    ];
    double otherSum = 0;
    for (var i = 0; i < sortedCats.length; i++) {
      if (i < 3) {
        topCats.add(_DonutSlice(sortedCats[i].key, sortedCats[i].value, donutPalette[i]));
      } else {
        otherSum += sortedCats[i].value;
      }
    }
    if (otherSum > 0) {
      topCats.add(_DonutSlice('Others', otherSum, donutPalette[3]));
    }

    // Unified Recent Activity feed (real orders, bills, customers, products)
    final activities = <_ActivityEntry>[];
    for (final o in orders.orders.take(4)) {
      activities.add(_ActivityEntry(
        title: 'Order ${o.displayOrderNumber}',
        subtitle: '${o.customerName.isNotEmpty ? o.customerName : 'Customer'} · ${o.status.label}',
        time: o.date,
        amount: _money.format(o.total),
        icon: Icons.shopping_cart_outlined,
        fg: const Color(0xFF047857),
        bg: const Color(0xFFECFDF5),
        onTap: () => AppNavigation.openOrderDetails(context, order: o),
      ));
    }
    for (final b in bills.recentBills.take(4)) {
      activities.add(_ActivityEntry(
        title: 'Bill ${b.displayBillNumber} ${b.isPaid ? 'Paid' : 'Created'}',
        subtitle: b.customerName.isNotEmpty ? b.customerName : 'Walk-in Customer',
        time: b.date,
        amount: _money.format(b.total),
        icon: Icons.receipt_long_outlined,
        fg: const Color(0xFF7C3AED),
        bg: const Color(0xFFF5F3FF),
        onTap: () => AppNavigation.openBillDetails(context, bill: b),
      ));
    }
    activities.sort((a, b) => b.time.compareTo(a.time));

    final isLoading = !bills.loaded || !customers.loaded;

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.emerald,
          onRefresh: () async {
            await Future.wait([
              bills.syncFromSupabase(),
              orders.syncFromSupabase(),
              customers.syncFromSupabase(),
              catalog.loadProducts(),
              _loadUnreadNotifs(),
              _loadCategories(),
            ]);
          },
          child: ListView(
            padding: EdgeInsets.zero,
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              // ── 1. Soft Mint-Teal Executive Top Header ──
              Container(
                padding: const EdgeInsets.fromLTRB(8, 8, 12, 14),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    colors: [Color(0xFFECFDF5), Color(0xFFF0FDFA), Color(0xFFFFFFFF)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  border: Border(bottom: BorderSide(color: AppColors.border)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Row(
                            children: [
                              IconButton(
                                tooltip: 'Menu',
                                icon: const Icon(Icons.menu_rounded, size: 24, color: AppColors.forest),
                                onPressed: () => AppMenuDrawer.show(context),
                              ),
                              const SizedBox(width: 2),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Dashboard',
                                      style: TextStyle(
                                        fontSize: 18,
                                        fontWeight: FontWeight.w800,
                                        color: AppColors.forest,
                                        letterSpacing: -0.3,
                                      ),
                                    ),
                                    InkWell(
                                      onTap: () => Navigator.push(
                                        context,
                                        MaterialPageRoute(builder: (_) => const ShopManagementScreen()),
                                      ),
                                      borderRadius: BorderRadius.circular(6),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Flexible(
                                            child: Text(
                                              shopName,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: AppColors.textSecondary,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 3),
                                          const Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: AppColors.textSecondary),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        Row(
                          children: [
                            PopupMenuButton<String>(
                              initialValue: _selectedPeriod,
                              onSelected: (val) => setState(() => _selectedPeriod = val),
                              itemBuilder: (ctx) => const [
                                PopupMenuItem(value: 'Today', child: Text('Today')),
                                PopupMenuItem(value: 'Last 7 Days', child: Text('Last 7 Days')),
                                PopupMenuItem(value: 'Last 30 Days', child: Text('Last 30 Days')),
                                PopupMenuItem(value: 'All Time', child: Text('All Time')),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(999),
                                  border: Border.all(color: AppColors.border),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.calendar_today_outlined, size: 12, color: AppColors.brand700),
                                    const SizedBox(width: 5),
                                    Text(
                                      _selectedPeriod,
                                      style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.forest),
                                    ),
                                    const Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: AppColors.textSecondary),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            InkWell(
                              onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => const NotificationsScreen()),
                              ).then((_) => notifs.fetchUnreadCount()),
                              borderRadius: BorderRadius.circular(20),
                              child: Stack(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(8),
                                    decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                                    child: const Icon(Icons.notifications_outlined, size: 20, color: AppColors.ink700),
                                  ),
                                  if (notifs.unreadCount > 0)
                                    Positioned(
                                      top: 2,
                                      right: 2,
                                      child: Container(
                                        width: 8,
                                        height: 8,
                                        decoration: const BoxDecoration(color: AppColors.danger, shape: BoxShape.circle),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 6),
                            InkWell(
                              onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => ProfileScreen(onNavigate: widget.onNavigate)),
                              ),
                              child: Container(
                                width: 34,
                                height: 34,
                                decoration: const BoxDecoration(gradient: AppGradients.primary, shape: BoxShape.circle),
                                alignment: Alignment.center,
                                child: Text(
                                  auth.userName.isNotEmpty ? auth.userName[0].toUpperCase() : 'N',
                                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Colors.white),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 4, 4, 0),
                      child: Row(
                        children: [
                          const Expanded(
                            child: Text(
                              "Welcome back! Here's what's happening with your store today.",
                              style: TextStyle(fontSize: 12, color: AppColors.textSecondary, fontWeight: FontWeight.w500),
                            ),
                          ),
                          const SizedBox(width: 8),
                          FilledButton.icon(
                            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const BillScreen())),
                            icon: const Icon(Icons.add_rounded, size: 16),
                            label: const Text('POS Billing', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                            style: FilledButton.styleFrom(
                              backgroundColor: AppColors.emerald,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              minimumSize: Size.zero,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              Padding(
                padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // ── 2. 4 Sparkline Pastel KPI Cards ──
                    if (isLoading)
                      const SkeletonLoader(width: double.infinity, height: 180, radius: 16)
                    else
                      Column(
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: _SparkKpiCard(
                                  title: 'Total Orders',
                                  value: '${periodOrders.length}',
                                  sub: '${orders.orders.length} total',
                                  icon: Icons.shopping_cart_outlined,
                                  tint: const Color(0xFF10B981),
                                  bgGradient: const [Color(0xFFECFDF5), Colors.white],
                                  onTap: () => widget.onNavigate(3),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _SparkKpiCard(
                                  title: 'Total Sales',
                                  value: _money.format(totalSales),
                                  sub: '${periodBills.length} bills',
                                  icon: Icons.currency_rupee_rounded,
                                  tint: const Color(0xFF2563EB),
                                  bgGradient: const [Color(0xFFEFF6FF), Colors.white],
                                  onTap: () => widget.onNavigate(1),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: _SparkKpiCard(
                                  title: 'Total Customers',
                                  value: '${customersList.length}',
                                  sub: canViewOutstanding ? 'Due ${_money.format(totalReceivable > 0 ? totalReceivable : totalDueBills)}' : 'Khata directory',
                                  icon: Icons.people_outline_rounded,
                                  tint: const Color(0xFF8B5CF6),
                                  bgGradient: const [Color(0xFFF5F3FF), Colors.white],
                                  onTap: () => widget.onNavigate(4),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _SparkKpiCard(
                                  title: 'Total Products',
                                  value: '${catalog.totalProductCount}',
                                  sub: '${catalog.categories.length} categories',
                                  icon: Icons.inventory_2_outlined,
                                  tint: const Color(0xFFF59E0B),
                                  bgGradient: const [Color(0xFFFFFBEB), Colors.white],
                                  onTap: () => widget.onNavigate(2),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    const SizedBox(height: 14),

                    // ── 3. Sales Overview (Smooth Area Line Chart) ──
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Row(
                                children: [
                                  Icon(Icons.trending_up_rounded, size: 18, color: AppColors.emerald),
                                  SizedBox(width: 6),
                                  Text('Sales Overview', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.forest)),
                                ],
                              ),
                              Text('Last 7 Days', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppColors.textSecondary)),
                            ],
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            height: 150,
                            child: CustomPaint(
                              size: const Size(double.infinity, 150),
                              painter: _SalesAreaPainter(dayTotals, dayLabels, _money),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    // ── 4. Top Categories Donut ──
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Row(
                                children: [
                                  Icon(Icons.pie_chart_outline_rounded, size: 18, color: Color(0xFFF59E0B)),
                                  SizedBox(width: 6),
                                  Text('Top Categories', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.forest)),
                                ],
                              ),
                              InkWell(
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CategoriesScreen())),
                                child: const Text('View All →', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.blue600)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          if (topCats.isEmpty)
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 16),
                              child: Center(child: Text('No product category data yet', style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary))),
                            )
                          else
                            Row(
                              children: [
                                SizedBox(
                                  width: 118,
                                  height: 118,
                                  child: Stack(
                                    alignment: Alignment.center,
                                    children: [
                                      CustomPaint(
                                        size: const Size(118, 118),
                                        painter: _DonutPainter(topCats, totalCatSum),
                                      ),
                                      Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Text(
                                            '${totalCatSum > 0 ? ((topCats.first.value / totalCatSum) * 100).round() : 0}%',
                                            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.forest),
                                          ),
                                          SizedBox(
                                            width: 68,
                                            child: Text(
                                              topCats.first.label,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              textAlign: TextAlign.center,
                                              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    children: [
                                      for (final sl in topCats)
                                        Padding(
                                          padding: const EdgeInsets.symmetric(vertical: 4),
                                          child: Row(
                                            children: [
                                              Container(
                                                width: 10,
                                                height: 10,
                                                decoration: BoxDecoration(color: sl.color, shape: BoxShape.circle),
                                              ),
                                              const SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  sl.label,
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.textPrimary),
                                                ),
                                              ),
                                              Text(
                                                '${totalCatSum > 0 ? ((sl.value / totalCatSum) * 100).round() : 0}%',
                                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                                              ),
                                            ],
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    // ── 5. Categories & Subcategories Overview ──
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Expanded(
                                child: Text(
                                  'Categories & Subcategories Overview',
                                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              InkWell(
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CategoriesScreen())),
                                child: const Text('View All →', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.blue600)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          if (_apiCategories.isEmpty)
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 14),
                              child: Center(
                                child: Text('No categories configured yet', style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
                              ),
                            )
                          else
                            GridView.builder(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              itemCount: math.min(4, _apiCategories.length),
                              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: 2,
                                crossAxisSpacing: 10,
                                mainAxisSpacing: 10,
                                childAspectRatio: 1.15,
                              ),
                              itemBuilder: (_, i) {
                                final c = _apiCategories[i];
                                final subs = c['subcategories'] is List ? (c['subcategories'] as List).length : 0;
                                final active = c['status'] != 'inactive';
                                final img = _catImageUrl(c);
                                final icon = (c['icon']?.toString().trim().isNotEmpty ?? false) ? c['icon'].toString().trim() : '📦';
                                return InkWell(
                                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CategoriesScreen())),
                                  borderRadius: BorderRadius.circular(12),
                                  child: Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF8FAFC),
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(color: AppColors.border),
                                    ),
                                    child: Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        SizedBox(
                                          width: 44,
                                          height: 44,
                                          child: img != null
                                              ? ClipRRect(
                                                  borderRadius: BorderRadius.circular(8),
                                                  child: Image.network(img, fit: BoxFit.contain, errorBuilder: (_, __, ___) => Center(child: Text(icon, style: const TextStyle(fontSize: 24)))),
                                                )
                                              : Center(child: Text(icon, style: const TextStyle(fontSize: 26))),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          '${c['name']}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                                        ),
                                        Text(
                                          '($subs Subcategories)',
                                          style: const TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
                                        ),
                                        const SizedBox(height: 4),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: active ? const Color(0xFFECFDF5) : const Color(0xFFF1F5F9),
                                            borderRadius: BorderRadius.circular(10),
                                          ),
                                          child: Text(
                                            active ? 'Active' : 'Inactive',
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w700,
                                              color: active ? const Color(0xFF047857) : AppColors.textSecondary,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    // ── 6. Recent Activity ──
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Row(
                                children: [
                                  Icon(Icons.bolt_rounded, size: 18, color: AppColors.forest),
                                  SizedBox(width: 6),
                                  Text('Recent Activity', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.forest)),
                                ],
                              ),
                              InkWell(
                                onTap: () => widget.onNavigate(3),
                                child: const Text('View All →', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.blue600)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          if (activities.isEmpty)
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 14),
                              child: Center(child: Text('No recent activity yet', style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary))),
                            )
                          else
                            for (final a in activities.take(5))
                              InkWell(
                                onTap: a.onTap,
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 8),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 36,
                                        height: 36,
                                        decoration: BoxDecoration(color: a.bg, shape: BoxShape.circle),
                                        child: Icon(a.icon, size: 18, color: a.fg),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              a.title,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                                            ),
                                            Text(
                                              '${a.subtitle} · ${_relativeTime(a.time)}',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Text(
                                        a.amount,
                                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SparkKpiCard extends StatelessWidget {
  final String title;
  final String value;
  final String sub;
  final IconData icon;
  final Color tint;
  final List<Color> bgGradient;
  final VoidCallback onTap;

  const _SparkKpiCard({
    required this.title,
    required this.value,
    required this.sub,
    required this.icon,
    required this.tint,
    required this.bgGradient,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          gradient: LinearGradient(colors: bgGradient, begin: Alignment.topLeft, end: Alignment.bottomRight),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: tint.withValues(alpha: 0.22)),
          boxShadow: AppShadows.soft,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(10)),
                  child: Icon(icon, size: 18, color: Colors.white),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.textSecondary),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: AppColors.forest),
            ),
            const SizedBox(height: 2),
            Text(sub, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: tint)),
          ],
        ),
      ),
    );
  }
}

class _DonutSlice {
  final String label;
  final double value;
  final Color color;
  _DonutSlice(this.label, this.value, this.color);
}

class _ActivityEntry {
  final String title;
  final String subtitle;
  final DateTime time;
  final String amount;
  final IconData icon;
  final Color fg;
  final Color bg;
  final VoidCallback onTap;

  _ActivityEntry({
    required this.title,
    required this.subtitle,
    required this.time,
    required this.amount,
    required this.icon,
    required this.fg,
    required this.bg,
    required this.onTap,
  });
}

class _SalesAreaPainter extends CustomPainter {
  final List<double> values;
  final List<String> labels;
  final NumberFormat money;

  _SalesAreaPainter(this.values, this.labels, this.money);

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    final maxVal = values.reduce(math.max);
    final ceiling = maxVal > 0 ? maxVal * 1.18 : 100.0;
    const leftPad = 8.0;
    const rightPad = 8.0;
    const topPad = 24.0;
    const bottomPad = 24.0;
    final w = size.width - leftPad - rightPad;
    final h = size.height - topPad - bottomPad;

    final gridPaint = Paint()
      ..color = const Color(0xFFE2E8F0)
      ..strokeWidth = 1;
    for (var i = 0; i < 4; i++) {
      final y = topPad + (h / 3) * i;
      canvas.drawLine(Offset(leftPad, y), Offset(size.width - rightPad, y), gridPaint);
    }

    final pts = <Offset>[];
    for (var i = 0; i < values.length; i++) {
      final x = leftPad + (values.length == 1 ? w / 2 : (w * i / (values.length - 1)));
      final y = topPad + h - (values[i] / ceiling) * h;
      pts.add(Offset(x, y));
    }

    final linePath = Path()..moveTo(pts.first.dx, pts.first.dy);
    for (var i = 1; i < pts.length; i++) {
      linePath.lineTo(pts[i].dx, pts[i].dy);
    }

    final areaPath = Path.from(linePath)
      ..lineTo(pts.last.dx, topPad + h)
      ..lineTo(pts.first.dx, topPad + h)
      ..close();

    final areaPaint = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0x4410B981), Color(0x0510B981)],
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
      ).createShader(Rect.fromLTWH(leftPad, topPad, w, h));
    canvas.drawPath(areaPath, areaPaint);

    final strokePaint = Paint()
      ..color = const Color(0xFF10B981)
      ..strokeWidth = 2.6
      ..style = PaintingStyle.stroke;
    canvas.drawPath(linePath, strokePaint);

    var peakIdx = 0;
    for (var i = 1; i < values.length; i++) {
      if (values[i] >= values[peakIdx]) peakIdx = i;
    }

    for (var i = 0; i < pts.length; i++) {
      canvas.drawCircle(pts[i], i == peakIdx ? 5 : 3.5, Paint()..color = Colors.white);
      canvas.drawCircle(pts[i], i == peakIdx ? 3.5 : 2.5, Paint()..color = const Color(0xFF059669));
    }

    // Peak floating pill
    final peakPt = pts[peakIdx];
    final peakText = money.format(values[peakIdx]);
    final tp = TextPainter(
      text: TextSpan(
        text: peakText,
        style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Colors.white),
      ),
      textDirection: ui.TextDirection.ltr,
    )..layout();

    final pillW = tp.width + 14;
    final pillH = tp.height + 6;
    final pillLeft = (peakPt.dx - pillW / 2).clamp(leftPad, size.width - rightPad - pillW);
    final pillTop = (peakPt.dy - pillH - 8).clamp(0.0, topPad + h - pillH);
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(pillLeft, pillTop, pillW, pillH), const Radius.circular(8)),
      Paint()..color = const Color(0xFF059669),
    );
    tp.paint(canvas, Offset(pillLeft + 7, pillTop + 3));

    // X labels
    for (var i = 0; i < labels.length; i++) {
      final ltp = TextPainter(
        text: TextSpan(
          text: labels[i],
          style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
        ),
        textDirection: ui.TextDirection.ltr,
      )..layout();
      ltp.paint(canvas, Offset(pts[i].dx - ltp.width / 2, size.height - 16));
    }
  }

  @override
  bool shouldRepaint(covariant _SalesAreaPainter oldDelegate) => oldDelegate.values != values;
}

class _DonutPainter extends CustomPainter {
  final List<_DonutSlice> slices;
  final double total;

  _DonutPainter(this.slices, this.total);

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = math.min(size.width, size.height) / 2 - 12;
    final rect = Rect.fromCircle(center: center, radius: radius);

    if (total <= 0) {
      canvas.drawCircle(
        center,
        radius,
        Paint()
          ..color = const Color(0xFFE2E8F0)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 18,
      );
      return;
    }

    var startAngle = -math.pi / 2;
    for (final s in slices) {
      final sweep = (s.value / total) * math.pi * 2;
      final paint = Paint()
        ..color = s.color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 18
        ..strokeCap = StrokeCap.butt;
      canvas.drawArc(rect, startAngle, sweep - 0.04, false, paint);
      startAngle += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter oldDelegate) => oldDelegate.total != total;
}

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../models/saved_order.dart';
import '../navigation/app_navigation.dart';
import '../providers/orders_provider.dart';
import '../theme/app_theme.dart';
import '../widgets/app_bottom_nav.dart';
import '../widgets/page_chrome.dart';
import 'order_cart_screen.dart';

/// Orders (website: Orders), rebuilt for phones: status counts, search,
/// status chips + period, and one card per order.
class OrdersScreen extends StatefulWidget {
  final ValueChanged<int> onNavigate;

  const OrdersScreen({super.key, required this.onNavigate});

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  static const _statuses = ['All', 'Pending', 'Confirmed', 'Delivered', 'Billed', 'Cancelled'];

  final _searchCtrl = TextEditingController();
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  final _dateFormat = DateFormat('dd MMM yyyy');

  String _status = 'All';
  String _period = Period.all;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ordersProvider = context.read<OrdersProvider>();
      if (!ordersProvider.loaded) ordersProvider.load();
      ordersProvider.syncFromSupabase();
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  /// Search with or without '#'/'-' (ORD265436, #ORD-265436) or by customer.
  bool _matchesQuery(SavedOrder o, String query) {
    if (query.isEmpty) return true;
    final clean = query.replaceAll('#', '').replaceAll('-', '');
    final raw = o.orderNumber.toLowerCase();
    final disp = o.displayOrderNumber.toLowerCase();
    return o.customerName.toLowerCase().contains(query) ||
        raw.contains(query) ||
        disp.contains(query) ||
        (clean.isNotEmpty &&
            (raw.replaceAll('#', '').replaceAll('-', '').contains(clean) ||
                disp.replaceAll('#', '').replaceAll('-', '').contains(clean)));
  }

  bool _matchesStatus(SavedOrder o) {
    switch (_status) {
      case 'Pending':
        return o.status == OrderStatus.pending;
      case 'Confirmed':
        return o.status == OrderStatus.confirmed;
      case 'Delivered':
        return o.status == OrderStatus.delivered;
      case 'Billed':
        return o.isBilled;
      case 'Cancelled':
        return o.status == OrderStatus.cancelled;
    }
    return true;
  }

  void _newOrder() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OrderCartScreen()));

  void _share(List<SavedOrder> list) {
    final total = list.fold<double>(0, (a, x) => a + x.total);
    final b = StringBuffer()
      ..writeln('Orders (${list.length}) · $_period')
      ..writeln('Total: ${_money.format(total)}')
      ..writeln();
    for (final x in list.take(20)) {
      b.writeln('• ${x.orderNumber} — ${x.customerName} — ${_money.format(x.total)}');
    }
    if (list.length > 20) b.writeln('…and ${list.length - 20} more');
    Share.share(b.toString(), subject: 'Orders');
  }

  @override
  Widget build(BuildContext context) {
    final ordersProvider = context.watch<OrdersProvider>();
    final all = List<SavedOrder>.from(ordersProvider.orders)..sort((a, b) => b.date.compareTo(a.date));

    final inPeriod = all.where((o) => Period.contains(_period, o.date)).toList();
    final query = _searchCtrl.text.trim().toLowerCase();
    final shown = inPeriod.where((o) => _matchesQuery(o, query) && _matchesStatus(o)).toList();

    final pending = inPeriod.where((o) => o.status == OrderStatus.pending).length;
    final value = inPeriod
        .where((o) => o.status != OrderStatus.cancelled)
        .fold<double>(0, (a, x) => a + x.total);

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Orders',
            subtitle: '${all.length} ${all.length == 1 ? 'order' : 'orders'} in total',
            actions: [
              TopBarIconButton(icon: Icons.ios_share_rounded, tooltip: 'Share summary', onTap: () => _share(shown)),
              const NotificationBellButton(),
            ],
            bottom: AppSearchField(
              controller: _searchCtrl,
              hint: 'Search order number or customer',
              onChanged: (_) => setState(() {}),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: AppColors.brand600,
              onRefresh: ordersProvider.syncFromSupabase,
              child: CustomScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
                      child: Row(
                        children: [
                          Expanded(
                            child: StatTile(
                              label: 'Order value',
                              value: _money.format(value),
                              icon: Icons.inventory_2_outlined,
                              hint: '${inPeriod.length} ${inPeriod.length == 1 ? 'order' : 'orders'}',
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: StatTile(
                              label: 'Pending',
                              value: '$pending',
                              icon: Icons.schedule_rounded,
                              tone: pending > 0 ? Tone.warning : Tone.success,
                              hint: pending > 0 ? 'Need action' : 'All handled',
                              onTap: pending > 0 ? () => setState(() => _status = 'Pending') : null,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.only(top: 10, bottom: 6),
                      child: Row(
                        children: [
                          Expanded(
                            child: FilterChipsRow<String>(
                              values: _statuses,
                              selected: _status,
                              label: (s) => s,
                              onSelected: (s) => setState(() => _status = s),
                              padding: const EdgeInsets.only(left: 16, right: 8),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.only(right: 16),
                            child: PeriodPill(value: _period, onChanged: (p) => setState(() => _period = p)),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (!ordersProvider.loaded)
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      sliver: SliverToBoxAdapter(child: SkeletonLoader.list(count: 6)),
                    )
                  else if (shown.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: EmptyState(
                        icon: Icons.assignment_outlined,
                        title: all.isEmpty ? 'No orders yet' : 'No orders match',
                        subtitle: all.isEmpty
                            ? 'Create your first order with "New order".'
                            : 'Try another status, period or search.',
                        buttonLabel: all.isEmpty ? 'New order' : null,
                        onButtonPressed: all.isEmpty ? _newOrder : null,
                      ),
                    )
                  else ...[
                    SliverToBoxAdapter(child: ListCaption('${shown.length} ${shown.length == 1 ? 'order' : 'orders'}')),
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
                      sliver: SliverList.builder(
                        itemCount: shown.length,
                        itemBuilder: (_, i) => _orderCard(shown[i]),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'new-order',
        onPressed: _newOrder,
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New order', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      bottomNavigationBar: AppBottomNav(currentIndex: 3, onTap: widget.onNavigate),
    );
  }

  Widget _orderCard(SavedOrder o) {
    var tone = Tone.warning;
    var status = o.status.label;
    if (o.status == OrderStatus.delivered) {
      tone = Tone.success;
    } else if (o.status == OrderStatus.confirmed) {
      tone = Tone.info;
    } else if (o.isBilled) {
      tone = Tone.success;
      status = 'Billed';
    } else if (o.status == OrderStatus.cancelled) {
      tone = Tone.danger;
    }
    final name = o.customerName.isNotEmpty ? o.customerName : 'Walk-in customer';
    final items = o.items.length;
    return ListCard(
      onTap: () => AppNavigation.openOrderDetails(context, order: o),
      leading: ListThumb(fallbackText: name, size: 44),
      title: name,
      subtitle: '#${o.displayOrderNumber} · ${_dateFormat.format(o.date)}',
      meta: [
        Pill(status, tone: tone),
        Pill('$items ${items == 1 ? 'item' : 'items'}', icon: Icons.shopping_bag_outlined),
      ],
      value: _money.format(o.total),
      valueColor: o.status == OrderStatus.cancelled ? AppColors.textSecondary : AppColors.forest,
    );
  }
}

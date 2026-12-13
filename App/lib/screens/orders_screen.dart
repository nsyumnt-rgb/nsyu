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
import 'bills_list_screen.dart';
import 'order_cart_screen.dart';

/// Bill / Order hub (Orders view) with independent Order Status & Payment Status
/// inline controls, channel & payment status filtering, and compact unit pills.
class OrdersScreen extends StatefulWidget {
  final ValueChanged<int> onNavigate;

  const OrdersScreen({super.key, required this.onNavigate});

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  static const _statuses = [
    'All',
    'Pending',
    'Confirmed',
    'Processing',
    'Ready for Pickup',
    'Dispatched',
    'Shipped',
    'Delivered',
    'On Hold',
    'Returned',
    'Billed',
    'Cancelled',
  ];

  final _searchCtrl = TextEditingController();
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  final _dateFormat = DateFormat('dd MMM yyyy');

  String _status = 'All';
  String _paymentFilter = 'All';
  String _channelFilter = 'All';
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

  /// Search with or without '#'/'-' (ORD265436, #ORD-265436) or by customer/phone.
  bool _matchesQuery(SavedOrder o, String query) {
    if (query.isEmpty) return true;
    final clean = query.replaceAll('#', '').replaceAll('-', '');
    final raw = o.orderNumber.toLowerCase();
    final disp = o.displayOrderNumber.toLowerCase();
    return o.customerName.toLowerCase().contains(query) ||
        o.customerPhone.toLowerCase().contains(query) ||
        raw.contains(query) ||
        disp.contains(query) ||
        (clean.isNotEmpty &&
            (raw.replaceAll('#', '').replaceAll('-', '').contains(clean) ||
                disp.replaceAll('#', '').replaceAll('-', '').contains(clean)));
  }

  bool _matchesStatus(SavedOrder o) {
    if (_status == 'All') return true;
    if (_status == 'Billed') return o.isBilled;
    return o.status.label.toLowerCase() == _status.toLowerCase();
  }

  bool _matchesPayment(SavedOrder o) {
    if (_paymentFilter == 'All') return true;
    return o.paymentStatus.toLowerCase() == _paymentFilter.toLowerCase();
  }

  bool _matchesChannel(SavedOrder o) {
    if (_channelFilter == 'All') return true;
    return o.channel.toLowerCase() == _channelFilter.toLowerCase();
  }

  void _newOrder() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OrderCartScreen()));

  void _share(List<SavedOrder> list) {
    final total = list.fold<double>(0, (a, x) => a + x.total);
    final b = StringBuffer()
      ..writeln('Orders (${list.length}) · $_period')
      ..writeln('Total: ${_money.format(total)}')
      ..writeln();
    for (final x in list.take(20)) {
      b.writeln('• ${x.orderNumber} — ${x.customerName} — ${x.status.label} / ${x.paymentStatus} — ${_money.format(x.total)}');
    }
    if (list.length > 20) b.writeln('…and ${list.length - 20} more');
    Share.share(b.toString(), subject: 'Orders');
  }

  Future<void> _showInlineOrderStatusSheet(SavedOrder o) async {
    if (o.isBilled) {
      showAppSnackBar(context, 'Order ${o.displayOrderNumber} is already billed.', isError: true);
      return;
    }
    const choices = [
      OrderStatus.pending,
      OrderStatus.confirmed,
      OrderStatus.processing,
      OrderStatus.readyForPickup,
      OrderStatus.dispatched,
      OrderStatus.shipped,
      OrderStatus.delivered,
      OrderStatus.onHold,
      OrderStatus.returned,
      OrderStatus.cancelled,
    ];
    final picked = await showModalBottomSheet<OrderStatus>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: DraggableScrollableSheet(
          initialChildSize: 0.62,
          minChildSize: 0.4,
          maxChildSize: 0.85,
          expand: false,
          builder: (ctx, sc) => Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Order Status · ${o.displayOrderNumber}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                  ],
                ),
                const SizedBox(height: 6),
                Expanded(
                  child: ListView(
                    controller: sc,
                    children: [
                      for (final s in choices)
                        ListTile(
                          dense: true,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          selected: s == o.status,
                          selectedTileColor: const Color(0xFFECFDF5),
                          title: Text(s.label, style: TextStyle(fontWeight: s == o.status ? FontWeight.w800 : FontWeight.w600)),
                          trailing: s == o.status ? const Icon(Icons.check_rounded, color: AppColors.emerald) : null,
                          onTap: () => Navigator.pop(ctx, s),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (picked == null || picked == o.status || !mounted) return;
    try {
      await context.read<OrdersProvider>().setStatus(o.orderNumber, picked);
      if (mounted) showAppSnackBar(context, '${o.displayOrderNumber} status → ${picked.label}');
    } catch (e) {
      if (mounted) showAppSnackBar(context, 'Failed: $e', isError: true);
    }
  }

  Future<void> _showInlinePaymentSheet(SavedOrder o) async {
    final amountCtrl = TextEditingController(
      text: o.dueAmount > 0 ? o.dueAmount.toStringAsFixed(0) : '',
    );
    var selectedMethod = o.paymentMethod;
    var selectedStatus = o.paymentStatus;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(18, 16, 18, MediaQuery.of(ctx).viewInsets.bottom + 18),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Payment · ${o.displayOrderNumber}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                    ],
                  ),
                  Text(
                    'Total: ${_money.format(o.total)}  ·  Paid: ${_money.format(o.paidAmount)}  ·  Due: ${_money.format(o.dueAmount)}',
                    style: const TextStyle(fontSize: 12, color: AppColors.textSecondary, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 14),
                  const Text('Record Payment Amount (₹)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: amountCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(prefixText: '₹ ', hintText: 'Amount received'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: PaymentMethodMaster.all.any((m) => m.code == selectedMethod) ? selectedMethod : 'cash',
                          decoration: const InputDecoration(labelText: 'Method'),
                          items: PaymentMethodMaster.all
                              .map((m) => DropdownMenuItem(value: m.code, child: Text(m.label, overflow: TextOverflow.ellipsis)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setD(() => selectedMethod = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: AppColors.emerald),
                    onPressed: () async {
                      final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                      if (amt <= 0) {
                        showAppSnackBar(context, 'Enter a valid amount > 0', isError: true);
                        return;
                      }
                      Navigator.pop(ctx);
                      try {
                        await context.read<OrdersProvider>().recordPayment(o, amount: amt, paymentMethod: selectedMethod);
                        if (mounted) showAppSnackBar(context, 'Recorded ₹${amt.toStringAsFixed(0)} via ${PaymentMethodMaster.labelFor(selectedMethod)}');
                      } catch (e) {
                        if (mounted) showAppSnackBar(context, 'Failed: $e', isError: true);
                      }
                    },
                    child: const Text('Record Payment'),
                  ),
                  const Divider(height: 24),
                  const Text('Or Set Payment Status Directly', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: PaymentStatusCatalog.all.map((ps) {
                      final active = ps == selectedStatus;
                      return ChoiceChip(
                        label: Text(ps, style: const TextStyle(fontSize: 11.5)),
                        selected: active,
                        selectedColor: const Color(0xFFD1FAE5),
                        onSelected: (_) async {
                          setD(() => selectedStatus = ps);
                          Navigator.pop(ctx);
                          try {
                            await context.read<OrdersProvider>().setPaymentStatus(o.orderNumber, ps);
                            if (mounted) showAppSnackBar(context, '${o.displayOrderNumber} payment → $ps');
                          } catch (e) {
                            if (mounted) showAppSnackBar(context, 'Failed: $e', isError: true);
                          }
                        },
                      );
                    }).toList(),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ordersProvider = context.watch<OrdersProvider>();
    final all = List<SavedOrder>.from(ordersProvider.orders)..sort((a, b) => b.date.compareTo(a.date));

    final inPeriod = all.where((o) => Period.contains(_period, o.date)).toList();
    final query = _searchCtrl.text.trim().toLowerCase();
    final shown = inPeriod
        .where((o) => _matchesQuery(o, query) && _matchesStatus(o) && _matchesPayment(o) && _matchesChannel(o))
        .toList();

    final pending = inPeriod.where((o) => o.status == OrderStatus.pending).length;
    final value = inPeriod.where((o) => o.status != OrderStatus.cancelled).fold<double>(0, (a, x) => a + x.total);

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Bill / Order',
            subtitle: '${all.length} ${all.length == 1 ? 'order' : 'orders'} · Independent Status & Payment',
            actions: [
              TopBarIconButton(
                icon: Icons.receipt_long_outlined,
                tooltip: 'View Bills / Invoices',
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => BillsListScreen(onNavigate: widget.onNavigate)),
                ),
              ),
              TopBarIconButton(icon: Icons.ios_share_rounded, tooltip: 'Share summary', onTap: () => _share(shown)),
              const NotificationBellButton(),
            ],
            bottom: Row(
              children: [
                Expanded(
                  child: AppSearchField(
                    controller: _searchCtrl,
                    hint: 'Search order #, customer, phone',
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const SizedBox(width: 8),
                PeriodPill(value: _period, height: 44, onChanged: (p) => setState(() => _period = p)),
              ],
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
                  // Channel + Payment Status Filter Row
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                      child: Row(
                        children: [
                          for (final ch in ['All', 'Online', 'Offline'])
                            Padding(
                              padding: const EdgeInsets.only(right: 6),
                              child: ChoiceChip(
                                label: Text(ch, style: const TextStyle(fontSize: 11.5)),
                                selected: _channelFilter == ch,
                                selectedColor: const Color(0xFFECFDF5),
                                onSelected: (_) => setState(() => _channelFilter = ch),
                              ),
                            ),
                          const Spacer(),
                          PopupMenuButton<String>(
                            initialValue: _paymentFilter,
                            onSelected: (v) => setState(() => _paymentFilter = v),
                            itemBuilder: (_) => [
                              const PopupMenuItem(value: 'All', child: Text('Any payment')),
                              for (final p in PaymentStatusCatalog.all) PopupMenuItem(value: p, child: Text(p)),
                            ],
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: AppColors.border),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(Icons.payments_outlined, size: 13, color: AppColors.brand700),
                                  const SizedBox(width: 5),
                                  Text(
                                    _paymentFilter == 'All' ? 'Payment' : _paymentFilter,
                                    style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.forest),
                                  ),
                                  const Icon(Icons.keyboard_arrow_down_rounded, size: 15),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.only(top: 8, bottom: 6),
                      child: FilterChipsRow<String>(
                        values: _statuses,
                        selected: _status,
                        label: (s) => s,
                        onSelected: (s) => setState(() => _status = s),
                        padding: const EdgeInsets.symmetric(horizontal: 16),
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
                            ? 'Tap "New order" below to create your first order.'
                            : 'Try another order status, payment status, channel or search.',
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
      floatingActionButton: KeyboardHiddenFab(
        child: FloatingActionButton(
          heroTag: 'new-order',
          onPressed: _newOrder,
          tooltip: 'New order',
          backgroundColor: AppColors.brand600,
          foregroundColor: Colors.white,
          child: const Icon(Icons.add_shopping_cart_rounded, size: 26),
        ),
      ),
      bottomNavigationBar: AppBottomNav(currentIndex: 3, onTap: widget.onNavigate),
    );
  }

  Tone _orderTone(SavedOrder o) {
    if (o.isBilled || o.status == OrderStatus.delivered) return Tone.success;
    if (o.status == OrderStatus.confirmed ||
        o.status == OrderStatus.processing ||
        o.status == OrderStatus.readyForPickup ||
        o.status == OrderStatus.dispatched ||
        o.status == OrderStatus.shipped) {
      return Tone.info;
    }
    if (o.status == OrderStatus.cancelled || o.status == OrderStatus.returned) return Tone.danger;
    return Tone.warning;
  }

  Tone _paymentTone(String ps) {
    switch (ps) {
      case 'Paid':
      case 'Overpaid':
        return Tone.success;
      case 'Partially Paid':
      case 'Refund Pending':
        return Tone.warning;
      case 'Refunded':
      case 'Partially Refunded':
        return Tone.info;
      default:
        return Tone.danger;
    }
  }

  Widget _orderCard(SavedOrder o) {
    final name = o.customerName.isNotEmpty ? o.customerName : 'Walk-in customer';
    final statusLabel = o.isBilled ? 'Billed' : o.status.label;
    return ListCard(
      onTap: () => AppNavigation.openOrderDetails(context, order: o),
      leading: ListThumb(fallbackText: name, size: 44),
      title: name,
      subtitle: '${o.displayOrderNumber} · ${_dateFormat.format(o.date)} · ${o.paymentMethodLabel}',
      meta: [
        InkWell(
          onTap: () => _showInlinePaymentSheet(o),
          borderRadius: BorderRadius.circular(12),
          child: Pill('${o.paymentStatus} ▾', tone: _paymentTone(o.paymentStatus)),
        ),
        InkWell(
          onTap: () => _showInlineOrderStatusSheet(o),
          borderRadius: BorderRadius.circular(12),
          child: Pill(o.isBilled ? statusLabel : '$statusLabel ▾', tone: _orderTone(o)),
        ),
        Pill(o.unitsLabel, icon: Icons.shopping_bag_outlined),
      ],
      value: _money.format(o.total),
      valueCaption: o.dueAmount > 0 ? 'Due ${_money.format(o.dueAmount)}' : null,
      valueColor: o.status == OrderStatus.cancelled ? AppColors.textSecondary : AppColors.forest,
    );
  }
}

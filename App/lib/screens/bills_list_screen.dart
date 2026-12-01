import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../models/saved_bill.dart';
import '../navigation/app_navigation.dart';
import '../providers/bills_provider.dart';
import '../theme/app_theme.dart';
import '../widgets/app_bottom_nav.dart';
import '../widgets/page_chrome.dart';
import 'order_cart_screen.dart';

/// Sales invoices (website: Billing → Sales invoices), rebuilt for phones:
/// summary tiles, search, status chips + period, and one card per bill.
class BillsListScreen extends StatefulWidget {
  final ValueChanged<int> onNavigate;

  const BillsListScreen({super.key, required this.onNavigate});

  @override
  State<BillsListScreen> createState() => _BillsListScreenState();
}

class _BillsListScreenState extends State<BillsListScreen> {
  static const _statuses = ['All', 'Unpaid', 'Partial', 'Paid'];

  final _searchCtrl = TextEditingController();
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  final _dateFormat = DateFormat('dd MMM yyyy');

  String _status = 'All';
  String _period = Period.all;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final billsProvider = context.read<BillsProvider>();
      if (!billsProvider.loaded) billsProvider.load();
      billsProvider.syncFromSupabase();
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  static bool _paid(SavedBill b) => b.isPaid || b.due <= 0;
  static bool _partial(SavedBill b) => !_paid(b) && b.paidAmount > 0;

  /// Search with or without '#'/'-' (INV000017, #INV-000017) or by customer.
  bool _matchesQuery(SavedBill b, String query) {
    if (query.isEmpty) return true;
    final clean = query.replaceAll('#', '').replaceAll('-', '');
    final raw = b.billNumber.toLowerCase();
    final disp = b.displayBillNumber.toLowerCase();
    return b.customerName.toLowerCase().contains(query) ||
        raw.contains(query) ||
        disp.contains(query) ||
        (clean.isNotEmpty &&
            (raw.replaceAll('#', '').replaceAll('-', '').contains(clean) ||
                disp.replaceAll('#', '').replaceAll('-', '').contains(clean)));
  }

  void _newBill() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OrderCartScreen()));

  void _share(List<SavedBill> list) {
    final total = list.fold<double>(0, (a, x) => a + x.total);
    final due = list.fold<double>(0, (a, x) => a + x.dueAmount);
    final b = StringBuffer()
      ..writeln('Bills (${list.length}) · $_period')
      ..writeln('Total: ${_money.format(total)}')
      ..writeln('Due: ${_money.format(due)}')
      ..writeln();
    for (final x in list.take(20)) {
      b.writeln('• ${x.billNumber} — ${x.customerName} — ${_money.format(x.total)}');
    }
    if (list.length > 20) b.writeln('…and ${list.length - 20} more');
    Share.share(b.toString(), subject: 'Bills');
  }

  @override
  Widget build(BuildContext context) {
    final billsProvider = context.watch<BillsProvider>();
    final all = List<SavedBill>.from(billsProvider.bills)..sort((a, b) => b.date.compareTo(a.date));

    final inPeriod = all.where((b) => Period.contains(_period, b.date)).toList();
    final query = _searchCtrl.text.trim().toLowerCase();
    final shown = inPeriod.where((b) {
      if (!_matchesQuery(b, query)) return false;
      switch (_status) {
        case 'Paid':
          return _paid(b) && b.status != BillStatus.cancelled && b.status != BillStatus.returned;
        case 'Partial':
          return _partial(b);
        case 'Unpaid':
          return !_paid(b) && b.paidAmount <= 0;
      }
      return true;
    }).toList();

    final billed = inPeriod.fold<double>(0, (a, x) => a + x.total);
    final due = inPeriod.fold<double>(0, (a, x) => a + (_paid(x) ? 0 : x.dueAmount));
    final unpaidCount = inPeriod.where((x) => !_paid(x)).length;

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Sales invoices',
            subtitle: '${all.length} ${all.length == 1 ? 'bill' : 'bills'} in total',
            actions: [
              TopBarIconButton(icon: Icons.ios_share_rounded, tooltip: 'Share summary', onTap: () => _share(shown)),
              const NotificationBellButton(),
            ],
            bottom: AppSearchField(
              controller: _searchCtrl,
              hint: 'Search bill number or customer',
              onChanged: (_) => setState(() {}),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: AppColors.brand600,
              onRefresh: billsProvider.syncFromSupabase,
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
                              label: 'Billed',
                              value: _money.format(billed),
                              icon: Icons.receipt_long_rounded,
                              hint: '${inPeriod.length} ${inPeriod.length == 1 ? 'bill' : 'bills'}',
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: StatTile(
                              label: 'To collect',
                              value: _money.format(due),
                              icon: Icons.account_balance_wallet_outlined,
                              tone: due > 0 ? Tone.danger : Tone.success,
                              hint: unpaidCount == 0 ? 'All settled' : '$unpaidCount open',
                              onTap: unpaidCount == 0 ? null : () => setState(() => _status = 'Unpaid'),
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
                  if (!billsProvider.loaded)
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      sliver: SliverToBoxAdapter(child: SkeletonLoader.list(count: 6)),
                    )
                  else if (shown.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: EmptyState(
                        icon: Icons.receipt_long_outlined,
                        title: all.isEmpty ? 'No bills yet' : 'No bills match',
                        subtitle: all.isEmpty
                            ? 'Create your first bill with "New bill".'
                            : 'Try another status, period or search.',
                        buttonLabel: all.isEmpty ? 'New bill' : null,
                        onButtonPressed: all.isEmpty ? _newBill : null,
                      ),
                    )
                  else ...[
                    SliverToBoxAdapter(child: ListCaption('${shown.length} ${shown.length == 1 ? 'bill' : 'bills'}')),
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
                      sliver: SliverList.builder(
                        itemCount: shown.length,
                        itemBuilder: (_, i) => _billCard(shown[i]),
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
        heroTag: 'new-bill',
        onPressed: _newBill,
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New bill', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      bottomNavigationBar: AppBottomNav(currentIndex: 1, onTap: widget.onNavigate),
    );
  }

  Widget _billCard(SavedBill b) {
    final paid = _paid(b);
    final partial = _partial(b);
    final name = b.customerName.isNotEmpty ? b.customerName : 'Walk-in customer';
    final items = b.items.length;
    return ListCard(
      onTap: () => AppNavigation.openBillDetails(context, bill: b),
      leading: ListThumb(fallbackText: name, size: 44),
      title: name,
      subtitle: '${b.displayBillNumber} · ${_dateFormat.format(b.date)}',
      meta: [
        if (b.status == BillStatus.cancelled)
          const Pill('Cancelled', tone: Tone.neutral)
        else if (b.status == BillStatus.returned)
          const Pill('Returned', tone: Tone.neutral)
        else
          Pill(
            paid ? 'Paid' : (partial ? 'Partial' : 'Unpaid'),
            tone: paid ? Tone.success : (partial ? Tone.warning : Tone.danger),
          ),
        Pill('$items ${items == 1 ? 'item' : 'items'}', icon: Icons.shopping_bag_outlined),
      ],
      value: _money.format(b.total),
      valueCaption: paid ? null : 'Due ${_money.format(b.dueAmount)}',
      valueColor: paid ? AppColors.forest : AppColors.danger,
    );
  }
}

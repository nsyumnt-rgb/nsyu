import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../models/customer.dart';
import '../models/saved_bill.dart';
import '../providers/auth_provider.dart';
import '../providers/bills_provider.dart';
import '../providers/customer_provider.dart';
import '../providers/notifications_provider.dart';
import '../theme/app_theme.dart';
import '../widgets/app_bottom_nav.dart';
import '../widgets/page_chrome.dart';
import '../features/ledger/whatsapp_share.dart';
import '../features/ledger/screens/payment_reminders_screen.dart';
import 'customer_ledger_detail_screen.dart';
import 'customer_picker_screen.dart';
import 'messaging/messaging_screen.dart';

/// Customers & Khata (website: Customers), rebuilt for phones: balance
/// tiles, search, balance chips and one card per customer account.
class LedgerScreen extends StatefulWidget {
  final ValueChanged<int> onNavigate;

  const LedgerScreen({super.key, required this.onNavigate});

  @override
  State<LedgerScreen> createState() => _LedgerScreenState();
}

class _LedgerScreenState extends State<LedgerScreen> {
  static const _filters = ['All', 'With due', 'Advance', 'Settled'];

  /// Accounts owing more than this are flagged for a reminder.
  static const _reminderThreshold = 5000.0;

  final _searchCtrl = TextEditingController();
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  String _filter = 'All';
  bool _hideBalance = false;
  String _query = '';
  int _remindEvery = defaultReminderDays;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final bills = context.read<BillsProvider>();
      final customers = context.read<CustomerProvider>();
      if (!bills.loaded) await bills.load();
      if (!bills.syncing) bills.syncFromSupabase();
      if (!customers.loaded) customers.load();
      if (mounted) context.read<NotificationsProvider>().fetchUnreadCount();
      final days = await loadReminderDays();
      if (mounted) setState(() => _remindEvery = days);
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  /// Latest payment receipt for a customer, if any.
  ({DateTime date, double amount})? _lastPayment(BillsProvider bills, String customerName) {
    final key = customerName.toLowerCase();
    final list = bills.paymentReceipts.where((p) => p.customerName.toLowerCase() == key).toList();
    if (list.isEmpty) return null;
    list.sort((a, b) => b.date.compareTo(a.date));
    return (date: list.first.date, amount: list.first.amount);
  }

  /// Customers from the customer list plus anyone who only appears on bills.
  List<LedgerParty> _parties(CustomerProvider customers, BillsProvider bills) {
    final map = <String, LedgerParty>{};
    for (final c in customers.customers) {
      if (c.isSupplier) continue;
      final key = c.name.trim().toLowerCase();
      map[key] = LedgerParty(
        name: c.name,
        totalDue: c.currentBalance,
        billCount: bills.bills.where((b) => b.customerName.trim().toLowerCase() == key).length,
      );
    }
    for (final p in bills.parties) {
      map.putIfAbsent(p.name.trim().toLowerCase(), () => p);
    }
    return map.values.toList()..sort((a, b) => b.totalDue.compareTo(a.totalDue));
  }

  String _amount(double v) => _hideBalance ? '₹ ••••' : _money.format(v);

  void _share(List<LedgerParty> owing, double total) {
    final shop = context.read<AuthProvider>().shopName;
    final b = StringBuffer()
      ..writeln('${shop.isNotEmpty ? '$shop — ' : ''}Outstanding balances')
      ..writeln('Total to collect: ${_money.format(total)} from ${owing.length} customers')
      ..writeln();
    for (final p in owing.take(30)) {
      b.writeln('• ${p.name} — ${_money.format(p.totalDue)}');
    }
    if (owing.length > 30) b.writeln('…and ${owing.length - 30} more');
    Share.share(b.toString(), subject: 'Outstanding balances');
  }

  void _addCustomer() =>
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CustomerPickerScreen()));

  @override
  Widget build(BuildContext context) {
    final bills = context.watch<BillsProvider>();
    final customers = context.watch<CustomerProvider>();
    final parties = _parties(customers, bills);

    final owing = parties.where((p) => p.totalDue > 0).toList();
    final toCollect = owing.fold(0.0, (s, p) => s + p.totalDue);
    final advance = parties.where((p) => p.totalDue < 0).fold(0.0, (s, p) => s - p.totalDue);
    final bigDues = owing.where((p) => p.totalDue > _reminderThreshold).length;
    final remindToday = remindersDueToday(customers.customers, _remindEvery).length;

    final q = _query.toLowerCase();
    final shown = parties.where((p) {
      if (q.isNotEmpty && !p.name.toLowerCase().contains(q)) return false;
      switch (_filter) {
        case 'With due':
          return p.totalDue > 0;
        case 'Advance':
          return p.totalDue < 0;
        case 'Settled':
          return p.totalDue == 0;
      }
      return true;
    }).toList();
    final loading = !customers.loaded || !bills.loaded;

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Customers & Khata',
            subtitle: '${parties.length} ${parties.length == 1 ? 'account' : 'accounts'}',
            actions: [
              TopBarIconButton(
                icon: _hideBalance ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                tooltip: _hideBalance ? 'Show amounts' : 'Hide amounts',
                onTap: () => setState(() => _hideBalance = !_hideBalance),
              ),
              TopBarIconButton(
                icon: Icons.ios_share_rounded,
                tooltip: 'Share balances',
                onTap: owing.isEmpty ? () => showAppSnackBar(context, 'No outstanding balances to share') : () => _share(owing, toCollect),
              ),
              const NotificationBellButton(),
            ],
            bottom: AppSearchField(
              controller: _searchCtrl,
              hint: 'Search customers',
              onChanged: (v) => setState(() => _query = v.trim()),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: AppColors.brand600,
              onRefresh: () => Future.wait([bills.syncFromSupabase(), customers.syncFromSupabase()]),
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
                              label: 'You get',
                              value: _amount(toCollect),
                              icon: Icons.call_received_rounded,
                              tone: toCollect > 0 ? Tone.danger : Tone.success,
                              hint: '${owing.length} with due',
                              onTap: owing.isEmpty ? null : () => setState(() => _filter = 'With due'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: StatTile(
                              label: 'Advance held',
                              value: _amount(advance),
                              icon: Icons.call_made_rounded,
                              tone: Tone.success,
                              hint: '${parties.where((p) => p.totalDue < 0).length} accounts',
                              onTap: advance <= 0 ? null : () => setState(() => _filter = 'Advance'),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (remindToday > 0)
                    SliverToBoxAdapter(child: _dailyRemindersBanner(remindToday)),
                  if (bigDues > 0)
                    SliverToBoxAdapter(child: _reminderBanner(bigDues)),
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.only(top: 10, bottom: 6),
                      child: FilterChipsRow<String>(
                        values: _filters,
                        selected: _filter,
                        label: (s) => s,
                        onSelected: (s) => setState(() => _filter = s),
                      ),
                    ),
                  ),
                  if (loading)
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      sliver: SliverToBoxAdapter(child: SkeletonLoader.list(count: 5)),
                    )
                  else if (shown.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: EmptyState(
                        icon: Icons.people_outline_rounded,
                        title: parties.isEmpty ? 'No customers yet' : 'No accounts match',
                        subtitle: parties.isEmpty
                            ? 'Customer accounts appear here as bills and payments are recorded.'
                            : (_query.isNotEmpty ? 'Nothing matches "$_query".' : 'Try another filter.'),
                        buttonLabel: parties.isEmpty ? 'Add customer' : null,
                        onButtonPressed: parties.isEmpty ? _addCustomer : null,
                      ),
                    )
                  else ...[
                    SliverToBoxAdapter(
                      child: ListCaption('${shown.length} ${shown.length == 1 ? 'account' : 'accounts'}'),
                    ),
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
                      sliver: SliverList.builder(
                        itemCount: shown.length,
                        itemBuilder: (_, i) => _accountCard(shown[i], customers, bills),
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
        heroTag: 'add-customer',
        onPressed: _addCustomer,
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Add customer', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      bottomNavigationBar: AppBottomNav(
        currentIndex: -1,
        navMode: BottomNavMode.ledger,
        onTap: widget.onNavigate,
      ),
    );
  }

  /// Today's WhatsApp payment reminders (customers not reminded in the last N days).
  Widget _dailyRemindersBanner(int count) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      child: Material(
        color: const Color(0xFFECFDF3),
        borderRadius: BorderRadius.circular(AppRadius.md),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.md),
          onTap: _openReminders,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(color: const Color(0xFFA7F3D0)),
            ),
            child: Row(
              children: [
                const Icon(Icons.schedule_send_outlined, size: 20, color: Color(0xFF047857)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '$count payment ${count == 1 ? 'reminder' : 'reminders'} due today',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF065F46)),
                  ),
                ),
                const Text('Send', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF047857))),
                const Icon(Icons.chevron_right_rounded, size: 18, color: Color(0xFF047857)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openReminders() async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PaymentRemindersScreen()));
    final days = await loadReminderDays();
    if (mounted) setState(() => _remindEvery = days);
  }

  Widget _reminderBanner(int count) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      child: Material(
        color: const Color(0xFFFFF1F2),
        borderRadius: BorderRadius.circular(AppRadius.md),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.md),
          onTap: () => _showReminderSheet(count),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(color: const Color(0xFFFECDD3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.notifications_active_outlined, size: 20, color: Color(0xFFBE123C)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '$count ${count == 1 ? 'customer owes' : 'customers owe'} over ${_money.format(_reminderThreshold)}',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF881337)),
                  ),
                ),
                const Text('Remind', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFFBE123C))),
                const Icon(Icons.chevron_right_rounded, size: 18, color: Color(0xFFBE123C)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showReminderSheet(int count) {
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('$count large dues', style: AppTextStyles.heading),
              const SizedBox(height: 6),
              const Text(
                'Send a payment reminder by WhatsApp or Email from Messages, or set up automatic due reminders.',
                style: TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.4),
              ),
              const SizedBox(height: 18),
              FilledButton.icon(
                icon: const Icon(Icons.send_rounded, size: 18),
                label: const Text('Write a reminder'),
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.brand600,
                  minimumSize: const Size.fromHeight(48),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                ),
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MessagingScreen()));
                },
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                icon: const Icon(Icons.schedule_send_outlined, size: 18),
                label: const Text('Auto reminders'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  foregroundColor: AppColors.forest,
                  side: const BorderSide(color: AppColors.border),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                ),
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MessagingScreen(initialTab: 2)));
                },
              ),
              TextButton(
                onPressed: () {
                  Navigator.pop(ctx);
                  setState(() => _filter = 'With due');
                },
                child: const Text('Show customers with due'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _accountCard(LedgerParty party, CustomerProvider customers, BillsProvider bills) {
    Customer? match;
    final key = party.name.trim().toLowerCase();
    for (final c in customers.customers) {
      if (c.name.trim().toLowerCase() == key) {
        match = c;
        break;
      }
    }

    final due = party.totalDue;
    final last = _lastPayment(bills, party.name);
    final billsLabel = '${party.billCount} ${party.billCount == 1 ? 'bill' : 'bills'}';
    final String subtitle;
    if (last != null && last.amount > 0) {
      subtitle = 'Paid ${_amount(last.amount)} on ${DateFormat('dd MMM yyyy').format(last.date)}';
    } else if (due > 0) {
      subtitle = '$billsLabel · pending collection';
    } else if (due < 0) {
      subtitle = '$billsLabel · advance balance';
    } else {
      subtitle = party.billCount > 0 ? '$billsLabel · settled' : 'Account settled';
    }

    return ListCard(
      onTap: () {
        Navigator.of(context)
            .push(MaterialPageRoute(
              builder: (_) => CustomerLedgerDetailScreen(partyName: party.name, customer: match),
            ))
            .then((_) {
          bills.syncFromSupabase();
          customers.syncFromSupabase();
        });
      },
      leading: ListThumb(fallbackText: party.name, size: 44),
      title: party.name,
      subtitle: subtitle,
      meta: [
        if (due > 0)
          const Pill('Due', tone: Tone.danger)
        else if (due < 0)
          const Pill('Advance', tone: Tone.success)
        else
          const Pill('Settled'),
        if (match != null && match.mobile.isNotEmpty) Pill(match.mobile, icon: Icons.phone_outlined),
      ],
      value: _amount(due.abs()),
      valueColor: due > 0 ? AppColors.danger : (due < 0 ? AppColors.success : AppColors.forest),
      valueAction: WhatsAppShareButton(
        // Red on the reminder day (or never reminded); green until the next date.
        reminderDue: match != null ? isReminderDue(match, _remindEvery) : due > 0,
        tooltip: due <= 0
            ? 'Send balance on WhatsApp'
            : (match != null && !isReminderDue(match, _remindEvery)
                ? 'Reminded · next ${DateFormat('dd MMM').format(nextReminderDate(match, _remindEvery)!)}'
                : 'Payment reminder due · send on WhatsApp'),
        onTap: () => shareBalanceOnWhatsApp(context, customerName: party.name, phone: match?.mobile, balance: due, customerId: match?.id),
      ),
    );
  }
}

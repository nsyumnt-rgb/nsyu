import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../models/customer.dart';
import '../../../models/customer_ledger_entry.dart';
import '../../../models/saved_bill.dart';
import '../../../providers/bills_provider.dart';
import '../../../providers/customer_provider.dart';
import '../../../providers/payments_provider.dart';
import '../../../services/supabase_service.dart';
import '../../../screens/collect_payment_screen.dart';
import '../../../theme/app_theme.dart';

import '../widgets/ledger_timeline_card.dart';
import '../widgets/customer_bills_tab_view.dart';
import '../widgets/customer_orders_tab_view.dart';
import '../widgets/customer_profile_sheet.dart';
import '../widgets/customer_ledger_bottom_bar.dart';
import '../widgets/ledger_entry_sheet.dart';
import '../whatsapp_share.dart';

class CustomerLedgerDetailScreen extends StatefulWidget {
  final String partyName;
  final Customer? customer;
  final String initialTab; // 'Ledger', 'Bills', 'Overview', 'Payments', 'Orders'

  const CustomerLedgerDetailScreen({
    super.key,
    required this.partyName,
    this.customer,
    this.initialTab = 'Ledger',
  });

  @override
  State<CustomerLedgerDetailScreen> createState() => _CustomerLedgerDetailScreenState();
}

class _CustomerLedgerDetailScreenState extends State<CustomerLedgerDetailScreen> {
  final _money = NumberFormat('#,##0');
  final _dateFormat = DateFormat('dd MMM yyyy');
  final _timeFormat = DateFormat('hh:mm a');
  final _supabaseService = SupabaseService();

  Customer? _customer;
  List<CustomerLedgerEntry> _backendEntries = [];
  double _currentBalance = 0.0;
  double _totalDebit = 0.0;
  double _totalCredit = 0.0;
  late String _activeTab;

  @override
  void initState() {
    super.initState();
    _customer = widget.customer;
    _activeTab = widget.initialTab;
    _fetchLiveLedger();
  }

  Future<void> _fetchLiveLedger() async {
    final custId = widget.customer?.id;
    if (custId == null || custId.isEmpty) return;

    try {
      final res = await _supabaseService.fetchCustomerLedger(custId, allShops: true);
      if (!mounted) return;
      setState(() {
        _currentBalance = (res['currentBalance'] as num?)?.toDouble() ?? 0.0;
        _totalDebit = (res['totalDebit'] as num?)?.toDouble() ?? 0.0;
        _totalCredit = (res['totalCredit'] as num?)?.toDouble() ?? 0.0;
        // Deleted / edited entries and the rows that undo them are kept on the
        // server for the record, but are not shown.
        final rawEntries = ((res['entries'] as List<CustomerLedgerEntry>?) ?? [])
            .where((e) => e.status != 'reversed' && !CustomerLedgerEntry.undoTypes.contains(e.referenceType))
            .toList();
        rawEntries.sort((a, b) => b.entryDate.compareTo(a.entryDate));
        _backendEntries = rawEntries;
      });
    } catch (_) {}
  }

  Future<void> _openCollectPayment() async {
    final cust = _customer ?? widget.customer;
    final paid = await Navigator.of(context).push<double>(
      MaterialPageRoute(
        builder: (_) => CollectPaymentScreen(customer: cust),
      ),
    );
    if (paid != null && paid > 0 && mounted) {
      setState(() {
        _currentBalance = _currentBalance - paid;
        _totalCredit += paid;
      });
      await _fetchLiveLedger();
      if (mounted) {
        context.read<CustomerProvider>().syncFromSupabase();
        context.read<BillsProvider>().syncFromSupabase();
        context.read<PaymentsProvider>().syncFromSupabase();
      }
    }
  }

  /// Received / Give from the ledger bottom bar.
  Future<void> _openQuickEntry({required bool isGive}) async {
    final cust = _customer ?? widget.customer;
    if (cust == null) return;
    final result = await showLedgerEntrySheet(context, customer: cust, isGive: isGive);
    if (result == null || !mounted) return;
    showAppSnackBar(context, isGive ? 'Give entry saved' : 'Received entry saved');
    await _afterEntryChange();
  }

  /// Tap on a Received / Give entry: edit it, or delete it with the owner password.
  Future<void> _openEntry(CustomerLedgerEntry e) async {
    final cust = _customer ?? widget.customer;
    if (cust == null) return;
    final result = await showLedgerEntrySheet(context, customer: cust, isGive: e.isGive, entry: e);
    if (result == null || !mounted) return;
    showAppSnackBar(context, result == 'deleted' ? 'Entry deleted' : 'Entry updated');
    await _afterEntryChange();
  }

  Future<void> _afterEntryChange() async {
    await _fetchLiveLedger();
    if (mounted) {
      context.read<CustomerProvider>().syncFromSupabase();
      context.read<BillsProvider>().syncFromSupabase();
      context.read<PaymentsProvider>().syncFromSupabase();
    }
  }

  Future<void> _removeEntryPhoto(int entryId) async {
    try {
      await _supabaseService.removeLedgerPhoto(entryId);
      if (!mounted) return;
      showAppSnackBar(context, 'Photo removed');
      await _fetchLiveLedger();
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  List<CustomerLedgerEntry> _buildTimeline(BillsProvider billsProvider) {
    if (_backendEntries.isNotEmpty) {
      return _backendEntries;
    }
    final bills = billsProvider.bills.where((b) {
      final matchesName = b.customerName.trim().toLowerCase() == widget.partyName.trim().toLowerCase();
      final matchesPhone = widget.customer?.mobile.isNotEmpty == true && b.customerPhone == widget.customer!.mobile;
      return matchesName || matchesPhone;
    }).toList();

    final List<CustomerLedgerEntry> entries = [];
    double running = 0.0;
    for (int i = 0; i < bills.length; i++) {
      final b = bills[i];
      running += b.total;
      entries.add(
        CustomerLedgerEntry(
          id: i + 1,
          customerId: int.tryParse(widget.customer?.id ?? '0') ?? 0,
          shopId: 1,
          entryType: 'debit',
          amount: b.total,
          runningBalance: running,
          referenceType: 'Sale',
          referenceId: i + 1,
          description: b.displayBillNumber.isNotEmpty ? b.displayBillNumber : 'Bill #${i + 1}',
          entryDate: b.date,
        ),
      );
      if (b.paidAmount > 0) {
        running -= b.paidAmount;
        entries.add(
          CustomerLedgerEntry(
            id: (i + 1) * 1000,
            customerId: int.tryParse(widget.customer?.id ?? '0') ?? 0,
            shopId: 1,
            entryType: 'credit',
            amount: b.paidAmount,
            runningBalance: running,
            referenceType: 'Payment',
            referenceId: (i + 1) * 1000,
            description: 'Payment for ${b.displayBillNumber}',
            entryDate: b.date.add(const Duration(minutes: 5)),
          ),
        );
      }
    }

    entries.sort((a, b) => b.entryDate.compareTo(a.entryDate));
    return entries;
  }

  void _printStatement(List<CustomerLedgerEntry> entries, double currentOutstanding) {
    final buffer = StringBuffer();
    buffer.writeln('CUSTOMER LEDGER STATEMENT — ${widget.partyName}');
    buffer.writeln('Current Outstanding: ₹${_money.format(currentOutstanding)}');
    buffer.writeln('==============================================');
    for (final e in entries) {
      buffer.writeln('${_dateFormat.format(e.entryDate)}  ${e.referenceType}  Debit: ₹${_money.format(e.debitAmount)}  Credit: ₹${_money.format(e.creditAmount)}  Balance: ₹${_money.format(e.runningBalance)}');
    }
    Share.share(buffer.toString(), subject: 'Ledger Statement - ${widget.partyName}');
  }

  @override
  Widget build(BuildContext context) {
    final billsProvider = context.watch<BillsProvider>();
    final timeline = _buildTimeline(billsProvider);

    final cust = _customer ?? widget.customer;
    final name = cust?.name ?? widget.partyName;
    final phone = cust?.mobile.isNotEmpty == true ? cust!.mobile : '-';

    final totalSales = _totalDebit != 0.0 ? _totalDebit : timeline.where((e) => e.isDebit).fold(0.0, (s, e) => s + e.amount);
    final totalPayments = _totalCredit != 0.0 ? _totalCredit : timeline.where((e) => e.isCredit).fold(0.0, (s, e) => s + e.amount);
    final currentOutstanding = _backendEntries.isNotEmpty ? _currentBalance : (totalSales - totalPayments);

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(72),
        child: Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            border: Border(bottom: BorderSide(color: AppColors.border)),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 18, color: AppColors.textPrimary),
                    onPressed: () => Navigator.pop(context),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: () => CustomerProfileSheetHelper.showProfileSheet(
                        context: context,
                        customer: cust,
                        partyName: widget.partyName,
                        currentBalance: currentOutstanding,
                        moneyFormatter: _money,
                        onCustomerUpdated: (updated) {
                          setState(() {
                            _customer = updated;
                            _currentBalance = updated.currentBalance;
                          });
                        },
                      ),
                      borderRadius: BorderRadius.circular(10),
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              gradient: const LinearGradient(
                                begin: Alignment.topLeft,
                                end: Alignment.bottomRight,
                                colors: [AppColors.navy900, AppColors.blue600],
                              ),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              name.isNotEmpty ? name[0].toUpperCase() : 'C',
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        name,
                                        style: const TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w700,
                                          color: AppColors.textPrimary,
                                        ),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    const SizedBox(width: 2),
                                    const Icon(Icons.chevron_right, size: 16, color: AppColors.textSecondary),
                                  ],
                                ),
                                Text(
                                  phone,
                                  style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.chat_bubble_outline_rounded, color: AppColors.success, size: 20),
                    tooltip: 'WhatsApp',
                    visualDensity: VisualDensity.compact,
                    constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                    onPressed: () {
                      final digits = phone.replaceAll(RegExp(r'[^0-9+]'), '');
                      if (digits.isNotEmpty && digits != '-') {
                        launchUrl(Uri.parse('https://wa.me/$digits'), mode: LaunchMode.externalApplication);
                      }
                    },
                  ),
                  IconButton(
                    icon: const Icon(Icons.phone_outlined, color: AppColors.navy900, size: 20),
                    tooltip: 'Call Customer',
                    visualDensity: VisualDensity.compact,
                    constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                    onPressed: () async {
                      if (phone.isNotEmpty && phone != '-') {
                        launchUrl(Uri(scheme: 'tel', path: phone));
                      }
                    },
                  ),
                  IconButton(
                    icon: const Icon(Icons.description_outlined, color: AppColors.navy900, size: 20),
                    tooltip: 'Statement',
                    visualDensity: VisualDensity.compact,
                    constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                    onPressed: () => _printStatement(timeline, currentOutstanding),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      body: Column(
        children: [
          _buildSubTabs(),
          Expanded(
            child: _activeTab == 'Orders'
                ? CustomerOrdersTabView(
                    customer: cust,
                    partyName: widget.partyName,
                    moneyFormatter: _money,
                    dateFormat: _dateFormat,
                    timeFormat: _timeFormat,
                  )
                : _activeTab == 'Bills'
                    ? CustomerBillsTabView(
                        customer: cust,
                        partyName: widget.partyName,
                        moneyFormatter: _money,
                        dateFormat: _dateFormat,
                        timeFormat: _timeFormat,
                      )
                    : _activeTab == 'Ledger'
                        ? _buildLedgerTab(timeline, currentOutstanding)
                        : _activeTab == 'Payments'
                            ? _buildPaymentsTab(timeline)
                            : _buildOverviewTab(name, phone, totalSales, totalPayments, currentOutstanding),
          ),
        ],
      ),
      bottomSheet: _activeTab == 'Ledger'
          ? CustomerLedgerBottomBar(
              onReceived: () => _openQuickEntry(isGive: false),
              onGive: () => _openQuickEntry(isGive: true),
            )
          : null,
    );
  }

  Widget _buildSubTabs() {
    final tabs = ['Overview', 'Bills', 'Orders', 'Payments', 'Ledger'];
    return Container(
      color: Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: tabs.map((t) {
            final isSelected = _activeTab == t;
            return Padding(
              padding: const EdgeInsets.only(right: 8),
              child: InkWell(
                onTap: () => setState(() => _activeTab = t),
                borderRadius: BorderRadius.circular(20),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 150),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                  decoration: BoxDecoration(
                    color: isSelected ? AppColors.blue50 : Colors.transparent,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: isSelected ? AppColors.blue600 : AppColors.border,
                      width: isSelected ? 1.4 : 1.0,
                    ),
                  ),
                  child: Text(
                    t,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                      color: isSelected ? AppColors.navy900 : AppColors.textSecondary,
                    ),
                  ),
                ),
              ),
            );
          }).toList(),
        ),
      ),
    );
  }

  Widget _buildLedgerTab(List<CustomerLedgerEntry> timeline, double currentOutstanding) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
      children: [
        // Total Due Header Card
        AppCard(
          padding: const EdgeInsets.all(18),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  StatusChip(
                    label: currentOutstanding > 0
                        ? 'Outstanding Due'
                        : (currentOutstanding < 0 ? 'Advance Balance' : 'All Settled'),
                    variant: currentOutstanding > 0
                        ? StatusChipVariant.danger
                        : (currentOutstanding < 0 ? StatusChipVariant.success : StatusChipVariant.neutral),
                  ),
                  if (timeline.isNotEmpty)
                    Text(
                      'Last: ${_dateFormat.format(timeline.first.entryDate)}',
                      style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              AmountText(
                amount: currentOutstanding.abs(),
                fontSize: 30,
                fontWeight: FontWeight.w800,
                color: currentOutstanding > 0 ? AppColors.danger : AppColors.success,
              ),
              const SizedBox(height: 6),
              if (timeline.isNotEmpty)
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(_dateFormat.format(timeline.first.entryDate), style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    const Text(' • ', style: TextStyle(color: AppColors.border)),
                    Text(
                      timeline.first.isCredit
                          ? '₹${_money.format(timeline.first.amount)} Received'
                          : '₹${_money.format(timeline.first.amount)} ${timeline.first.isGive ? 'Given' : 'Billed'}',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: timeline.first.isCredit ? AppColors.success : AppColors.danger,
                      ),
                    ),
                  ],
                )
              else
                const Text('No transactions yet', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // Timeline items
        if (timeline.isEmpty)
          const Center(
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 48, horizontal: 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.receipt_long_outlined, size: 48, color: AppColors.border),
                  SizedBox(height: 12),
                  Text(
                    'No transactions recorded yet',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.textPrimary),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Bills and payments for this customer will appear here.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: AppColors.textSecondary, fontSize: 12),
                  ),
                ],
              ),
            ),
          )
        else
          ..._buildGroupedTimelineWidgets(timeline),
      ],
    );
  }

  List<Widget> _buildGroupedTimelineWidgets(List<CustomerLedgerEntry> timeline) {
    final Map<String, List<CustomerLedgerEntry>> grouped = {};
    for (final e in timeline) {
      final dateKey = _dateFormat.format(e.entryDate);
      grouped.putIfAbsent(dateKey, () => []).add(e);
    }

    final List<Widget> widgets = [];
    for (final entry in grouped.entries) {
      widgets.add(LedgerDatePill(date: entry.key));
      widgets.add(const SizedBox(height: 8));

      for (final e in entry.value) {
        final ref = e.description.replaceAll(RegExp(r'^(Bill|Payment|Sale|Order)\s*#?'), '').trim();
        final timeStr = _timeFormat.format(e.entryDate);

        if (e.isGive) {
          widgets.add(Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: LedgerPaymentCard(
              title: 'Given',
              subtitle: timeStr,
              amount: e.amount,
              runningBalance: e.runningBalance,
              moneyFormatter: _money,
              isGive: true,
              notes: e.notes,
              photoUrl: e.attachmentUrl,
              onRemovePhoto: () => _removeEntryPhoto(e.id),
              onTap: () => _openEntry(e),
            ),
          ));
        } else if (e.isDebit) {
          widgets.add(Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: LedgerBillCard(
              billNo: ref.isNotEmpty ? formatInvoiceNumber(ref) : 'INV${(e.referenceId ?? 1).toString().padLeft(6, '0')}',
              time: timeStr,
              amount: e.amount,
              runningBalance: e.runningBalance,
              moneyFormatter: _money,
              hasPdf: true,
            ),
          ));
        } else {
          widgets.add(Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: LedgerPaymentCard(
              title: 'Payment Received',
              subtitle: '${e.description.contains("Cash") ? "Cash" : "Payment"} • $timeStr',
              amount: e.amount,
              runningBalance: e.runningBalance,
              moneyFormatter: _money,
              notes: e.notes != null && e.notes != 'Payment received' ? e.notes : null,
              photoUrl: e.attachmentUrl,
              onRemovePhoto: () => _removeEntryPhoto(e.id),
              onTap: e.isEditable ? () => _openEntry(e) : null,
              onWhatsApp: () => shareReceiptOnWhatsApp(
                context,
                customerName: (_customer ?? widget.customer)?.name ?? widget.partyName,
                phone: (_customer ?? widget.customer)?.mobile,
                amount: e.amount,
                date: e.entryDate,
                receiptNo: e.referenceCode,
                balanceAfter: e.runningBalance,
              ),
            ),
          ));
        }
      }
    }
    return widgets;
  }

  Widget _buildPaymentsTab(List<CustomerLedgerEntry> timeline) {
    final payments = timeline.where((e) => e.isCredit).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Payments (${payments.length})',
              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
            ),
            ElevatedButton.icon(
              icon: const Icon(Icons.add, size: 16),
              label: const Text('Collect Payment', style: TextStyle(fontSize: 12)),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF16A34A),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              ),
              onPressed: _openCollectPayment,
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (payments.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 32),
            child: Center(
              child: Text(
                'No payments recorded yet.',
                style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
              ),
            ),
          )
        else
          ...payments.map((p) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: LedgerPaymentCard(
                  title: 'Payment',
                  subtitle: '${_dateFormat.format(p.entryDate)} • ${_timeFormat.format(p.entryDate)}',
                  amount: p.amount,
                  moneyFormatter: _money,
                ),
              )),
      ],
    );
  }

  Widget _buildOverviewTab(
    String name,
    String phone,
    double totalSales,
    double totalPayments,
    double currentOutstanding,
  ) {
    final cust = _customer ?? widget.customer;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0xFFE2E8F0)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: const Color(0xFF38BDF8),
                    child: Text(
                      name.isNotEmpty ? name[0].toUpperCase() : 'C',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                        const SizedBox(height: 2),
                        Text(phone, style: const TextStyle(fontSize: 12.5, color: Color(0xFF64748B))),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _metricCol('Total Debit', '₹${_money.format(totalSales)}', const Color(0xFF0F172A)),
                  Container(width: 1, height: 32, color: const Color(0xFFE2E8F0)),
                  _metricCol('Total Credit', '₹${_money.format(totalPayments)}', const Color(0xFF16A34A)),
                  Container(width: 1, height: 32, color: const Color(0xFFE2E8F0)),
                  _metricCol(
                    currentOutstanding < 0 ? 'Advance' : 'Outstanding',
                    '₹ ${_money.format(currentOutstanding.abs())}',
                    currentOutstanding > 0 ? const Color(0xFFDC2626) : const Color(0xFF16A34A),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        ElevatedButton.icon(
          icon: const Icon(Icons.edit_outlined),
          label: const Text('Edit Customer Information'),
          style: ElevatedButton.styleFrom(
            backgroundColor: const Color(0xFF16A34A),
            foregroundColor: Colors.white,
            padding: const EdgeInsets.symmetric(vertical: 13),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          ),
          onPressed: () => CustomerProfileSheetHelper.showEditDialog(
            context: context,
            customer: cust,
            partyName: widget.partyName,
            onCustomerUpdated: (updated) {
              setState(() {
                _customer = updated;
                _currentBalance = updated.currentBalance;
              });
            },
          ),
        ),
      ],
    );
  }

  Widget _metricCol(String label, String value, Color color) {
    return Column(
      children: [
        Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
        const SizedBox(height: 4),
        Text(value, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: color)),
      ],
    );
  }
}

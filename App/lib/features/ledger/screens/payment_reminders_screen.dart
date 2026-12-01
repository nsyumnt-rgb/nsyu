import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../../config/supabase_config.dart';
import '../../../models/customer.dart';
import '../../../providers/customer_provider.dart';
import '../../../services/business_service.dart';
import '../../../theme/app_theme.dart';
import '../whatsapp_share.dart';

/// Daily payment reminders: customers with money due who were not reminded in
/// the last N days (N is a shop setting). One tap sends the WhatsApp reminder
/// picture from the shop's own WhatsApp; the customer then moves to "Reminded".

const reminderDayChoices = [1, 3, 7, 15, 30];
const defaultReminderDays = 7;

/// Reads "remind every N days" from the shop settings.
Future<int> loadReminderDays() async {
  try {
    final s = await BusinessService().shopSettings(SupabaseConfig.shopId);
    final n = int.tryParse('${s['reminderEveryDays'] ?? ''}');
    if (n != null && n > 0) return n;
  } catch (_) {}
  return defaultReminderDays;
}

bool _owes(Customer c) => !c.isSupplier && c.currentBalance > 0.005;

/// Next day this customer should be reminded (today if never reminded).
DateTime _nextDue(Customer c, int everyDays) {
  final last = c.lastRemindedAt;
  if (last == null) return DateTime(2000);
  final d = DateTime(last.year, last.month, last.day);
  return d.add(Duration(days: everyDays));
}

/// True when this customer owes money and the next reminder date has come.
bool isReminderDue(Customer c, int everyDays) {
  if (!_owes(c)) return false;
  final now = DateTime.now();
  return !_nextDue(c, everyDays).isAfter(DateTime(now.year, now.month, now.day));
}

/// Next reminder date, or null when never reminded.
DateTime? nextReminderDate(Customer c, int everyDays) => c.lastRemindedAt == null ? null : _nextDue(c, everyDays);

/// Customers whose reminder is due today, largest balance first.
List<Customer> remindersDueToday(List<Customer> customers, int everyDays) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  return customers.where((c) => _owes(c) && !_nextDue(c, everyDays).isAfter(today)).toList()
    ..sort((a, b) => b.currentBalance.compareTo(a.currentBalance));
}

class PaymentRemindersScreen extends StatefulWidget {
  const PaymentRemindersScreen({super.key});

  @override
  State<PaymentRemindersScreen> createState() => _PaymentRemindersScreenState();
}

class _PaymentRemindersScreenState extends State<PaymentRemindersScreen> {
  final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  final _day = DateFormat('dd MMM');
  int _every = defaultReminderDays;
  bool _loading = true;
  bool _savingDays = false;
  String? _sending;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final customers = context.read<CustomerProvider>();
    final days = await loadReminderDays();
    await customers.syncFromSupabase();
    if (mounted) {
      setState(() {
        _every = days;
        _loading = false;
      });
    }
  }

  Future<void> _setEvery(int days) async {
    if (days == _every) return;
    final before = _every;
    setState(() {
      _every = days;
      _savingDays = true;
    });
    try {
      await BusinessService().saveShopSettings(SupabaseConfig.shopId, {'reminderEveryDays': days});
      if (mounted) showAppSnackBar(context, 'Reminders every ${_daysLabel(days)}');
    } catch (e) {
      if (mounted) {
        setState(() => _every = before);
        showAppSnackBar(context, 'Only the shop owner can change this', isError: true);
      }
    } finally {
      if (mounted) setState(() => _savingDays = false);
    }
  }

  String _daysLabel(int d) => d == 1 ? 'day' : '$d days';

  Future<void> _send(Customer c) async {
    setState(() => _sending = c.id);
    await shareBalanceOnWhatsApp(context, customerName: c.name, phone: c.mobile, balance: c.currentBalance, customerId: c.id);
    if (mounted) setState(() => _sending = null);
  }

  @override
  Widget build(BuildContext context) {
    final customers = context.watch<CustomerProvider>().customers;
    final due = remindersDueToday(customers, _every);
    final dueIds = due.map((c) => c.id).toSet();
    final done = customers.where((c) => _owes(c) && !dueIds.contains(c.id)).toList()
      ..sort((a, b) => _nextDue(a, _every).compareTo(_nextDue(b, _every)));

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(title: const Text('Payment reminders', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17))),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                children: [
                  _intervalCard(),
                  const SizedBox(height: 14),
                  Text(
                    due.isEmpty ? 'No reminders due today' : 'Due today · ${due.length}',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                  ),
                  const SizedBox(height: 8),
                  if (due.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 18),
                      child: Text('Every customer with a balance has been reminded. New ones show up here on their day.',
                          textAlign: TextAlign.center, style: TextStyle(color: AppColors.textSecondary, fontSize: 12.5)),
                    ),
                  for (final c in due) _row(c, dueToday: true),
                  if (done.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text('Reminded · ${done.length}',
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                    const SizedBox(height: 8),
                    for (final c in done) _row(c, dueToday: false),
                  ],
                ],
              ),
            ),
    );
  }

  Widget _intervalCard() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            const Icon(Icons.schedule_send_outlined, size: 18, color: AppColors.success),
            const SizedBox(width: 8),
            Text('Remind every ${_daysLabel(_every)}',
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
            if (_savingDays) ...[
              const SizedBox(width: 8),
              const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
            ],
          ]),
          const SizedBox(height: 4),
          const Text('Customers with a balance come back to this list after this many days.',
              style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final d in reminderDayChoices)
                ChoiceChip(
                  label: Text(d == 1 ? 'Daily' : '$d days'),
                  selected: _every == d,
                  onSelected: _savingDays ? null : (_) => _setEvery(d),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _row(Customer c, {required bool dueToday}) {
    final last = c.lastRemindedAt;
    final info = dueToday
        ? (last == null ? 'Never reminded' : 'Last reminded ${_day.format(last)}')
        : 'Reminded ${_day.format(last!)} · next ${_day.format(_nextDue(c, _every))}';
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(c.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
                const SizedBox(height: 2),
                Text(c.mobile.isEmpty ? '$info · no mobile number' : info,
                    maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(_money.format(c.currentBalance),
              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: AppColors.danger)),
          const SizedBox(width: 10),
          if (dueToday)
            FilledButton.icon(
              onPressed: _sending != null ? null : () => _send(c),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFDC2626),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                minimumSize: const Size(0, 38),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              icon: _sending == c.id
                  ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.send_rounded, size: 16),
              label: const Text('Send', style: TextStyle(fontWeight: FontWeight.w800)),
            )
          else
            WhatsAppShareButton(
              tooltip: 'Send again on WhatsApp',
              onTap: () => _send(c),
            ),
        ],
      ),
    );
  }
}

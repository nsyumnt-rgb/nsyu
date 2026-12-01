import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../navigation/app_navigation.dart';
import '../../navigation/app_tabs.dart';
import '../../services/supabase_service.dart';

/// Sales report dashboard: totals with change vs the previous period, a sales
/// line chart (this period vs previous), sales by category and recent bills.
/// All numbers come from the shop's real bills (/reports/sales), counted by
/// local (IST) date; cancelled bills are not counted.

const _green = Color(0xFF0F7A4A);
const _ink = Color(0xFF0F172A);
const _muted = Color(0xFF64748B);
const _line = Color(0xFFE2E8F0);
const _up = Color(0xFF16A34A);
const _down = Color(0xFFDC2626);
const _prevBlue = Color(0xFF93C5FD);
const _catColors = [Color(0xFF2563EB), Color(0xFF16A34A), Color(0xFFF59E0B), Color(0xFFA855F7), Color(0xFF14B8A6)];

enum SalesRange { today, last7, last30, thisMonth, thisYear }

extension SalesRangeLabel on SalesRange {
  String get label => switch (this) {
        SalesRange.today => 'Today',
        SalesRange.last7 => 'Last 7 Days',
        SalesRange.last30 => 'Last 30 Days',
        SalesRange.thisMonth => 'This Month',
        SalesRange.thisYear => 'This Year',
      };
}

/// Indian short money: ₹950, ₹12.5k, ₹2.48L, ₹1.2Cr.
String compactRupees(double v, {bool symbol = true}) {
  final s = symbol ? '₹' : '';
  final a = v.abs();
  String t;
  if (a >= 1e7) {
    t = '${_trim(a / 1e7)}Cr';
  } else if (a >= 1e5) {
    t = '${_trim(a / 1e5)}L';
  } else if (a >= 1e3) {
    t = '${_trim(a / 1e3)}k';
  } else {
    t = a.toStringAsFixed(0);
  }
  return '${v < 0 ? '-' : ''}$s$t';
}

String _trim(double v) => v >= 100 ? v.toStringAsFixed(0) : v.toStringAsFixed(v >= 10 ? 1 : 2).replaceFirst(RegExp(r'\.?0+$'), '');

class _Bill {
  final DateTime date;
  final String number;
  final String customer;
  final int items;
  final double total;
  final double paid;
  final double due;
  final String payStatus;
  final String status;
  final int? customerId;
  final Map<String, double> byCategory;

  _Bill(this.date, this.number, this.customer, this.items, this.total, this.paid, this.due, this.payStatus, this.status,
      this.customerId, this.byCategory);

  static double _n(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;

  static _Bill? from(dynamic s) {
    if (s is! Map) return null;
    final d = DateTime.tryParse('${s['invoice_date'] ?? s['created_at'] ?? ''}')?.toLocal();
    if (d == null) return null;
    final cats = <String, double>{};
    var items = 0;
    for (final it in (s['items'] is List ? s['items'] as List : const [])) {
      if (it is! Map) continue;
      final qty = _n(it['quantity']);
      final sold = math.max(0.0, qty - _n(it['returned_quantity']));
      if (sold <= 0) continue;
      items += sold.round();
      final amount = qty > 0 ? _n(it['total_amount']) / qty * sold : 0.0;
      final product = it['product'] is Map ? it['product'] as Map : const {};
      final cat = product['category'] is Map ? '${(product['category'] as Map)['name'] ?? ''}'.trim() : '';
      final key = cat.isEmpty ? 'Others' : cat;
      cats[key] = (cats[key] ?? 0) + amount;
    }
    final customer = s['customer'] is Map ? '${(s['customer'] as Map)['name'] ?? ''}'.trim() : '';
    return _Bill(
      d,
      '${s['invoice_number'] ?? ''}',
      customer.isEmpty ? 'Walk-in customer' : customer,
      items,
      _n(s['total_amount']),
      _n(s['paid_amount']),
      _n(s['due_amount']),
      '${s['payment_status'] ?? ''}'.toUpperCase(),
      '${s['status'] ?? ''}'.toLowerCase(),
      int.tryParse('${s['customer_id'] ?? ''}'),
      cats,
    );
  }
}

class _Period {
  final DateTime from; // inclusive
  final DateTime to; // exclusive
  const _Period(this.from, this.to);
  bool has(DateTime d) => !d.isBefore(from) && d.isBefore(to);
}

class SalesDashboard extends StatefulWidget {
  const SalesDashboard({super.key});

  @override
  State<SalesDashboard> createState() => SalesDashboardState();
}

class SalesDashboardState extends State<SalesDashboard> {
  final _api = SupabaseService();
  final _rupee = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  SalesRange _range = SalesRange.last30;
  bool _loading = true;
  String? _error;
  List<_Bill> _now = const [];
  List<_Bill> _prev = const [];
  late _Period _cur;
  late _Period _old;

  @override
  void initState() {
    super.initState();
    load();
  }

  (_Period, _Period) _periods(SalesRange r) {
    final n = DateTime.now();
    final today = DateTime(n.year, n.month, n.day);
    final tomorrow = today.add(const Duration(days: 1));
    switch (r) {
      case SalesRange.today:
        return (_Period(today, tomorrow), _Period(today.subtract(const Duration(days: 1)), today));
      case SalesRange.last7:
        final f = today.subtract(const Duration(days: 6));
        return (_Period(f, tomorrow), _Period(f.subtract(const Duration(days: 7)), f));
      case SalesRange.last30:
        final f = today.subtract(const Duration(days: 29));
        return (_Period(f, tomorrow), _Period(f.subtract(const Duration(days: 30)), f));
      case SalesRange.thisMonth:
        final f = DateTime(n.year, n.month, 1);
        final pf = DateTime(n.year, n.month - 1, 1);
        // Same number of days of the previous month, so the comparison is fair.
        final days = tomorrow.difference(f).inDays;
        final pt = DateTime(pf.year, pf.month, math.min(days, DateTime(n.year, n.month, 0).day) + 1);
        return (_Period(f, tomorrow), _Period(pf, pt.isAfter(f) ? f : pt));
      case SalesRange.thisYear:
        final f = DateTime(n.year, 1, 1);
        return (_Period(f, tomorrow), _Period(DateTime(n.year - 1, 1, 1), DateTime(n.year - 1, n.month, n.day + 1)));
    }
  }

  Future<List<_Bill>> _fetch(_Period p) async {
    final res = await _api.fetchApi('/reports/sales', params: {
      'from': p.from.toUtc().toIso8601String(),
      'to': p.to.toUtc().toIso8601String(),
    });
    final data = res['data'] is Map ? res['data'] as Map : res;
    final list = data['sales'] is List ? data['sales'] as List : const [];
    return [
      for (final s in list)
        if (_Bill.from(s) case final b? when p.has(b.date) && b.status != 'cancelled') b,
    ];
  }

  Future<void> load() async {
    final (cur, old) = _periods(_range);
    setState(() {
      _loading = true;
      _error = null;
      _cur = cur;
      _old = old;
    });
    try {
      final r = await Future.wait([_fetch(cur), _fetch(old)]);
      if (!mounted) return;
      setState(() {
        _now = r[0]..sort((a, b) => b.date.compareTo(a.date));
        _prev = r[1];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  void setRange(SalesRange r) {
    if (r == _range) return;
    _range = r;
    load();
  }

  SalesRange get range => _range;

  /// Shares this period's bills as a CSV file (opens in Excel / Sheets).
  Future<void> exportCsv() async {
    if (_loading) return;
    String q(Object v) {
      final s = '$v';
      return s.contains(RegExp(r'[",\n]')) ? '"${s.replaceAll('"', '""')}"' : s;
    }

    final f = DateFormat('dd-MM-yyyy hh:mm a');
    final b = StringBuffer('Date,Bill No,Customer,Items,Total,Paid,Due,Payment,Status\n');
    for (final x in _now) {
      b.writeln([f.format(x.date), x.number, x.customer, x.items, x.total.toStringAsFixed(2), x.paid.toStringAsFixed(2),
        x.due.toStringAsFixed(2), _payLabel(x), _statusLabel(x)].map(q).join(','));
    }
    final dir = await getTemporaryDirectory();
    final name = 'sales_report_${_range.label.toLowerCase().replaceAll(' ', '_')}_${DateFormat('yyyyMMdd').format(DateTime.now())}.csv';
    final file = File('${dir.path}/$name');
    await file.writeAsString(b.toString());
    await Share.shareXFiles([XFile(file.path, mimeType: 'text/csv')], subject: 'Sales report · ${_range.label}');
  }

  /* ───────── numbers ───────── */

  double _sum(List<_Bill> l) => l.fold(0.0, (s, b) => s + b.total);
  int _customers(List<_Bill> l) => l.map((b) => b.customerId ?? -1).where((id) => id > 0).toSet().length;
  double _avg(List<_Bill> l) => l.isEmpty ? 0 : _sum(l) / l.length;

  /// Chart buckets: hours for Today, months for This Year, otherwise days.
  ({List<String> labels, List<double> now, List<double> prev}) _series() {
    List<double> fill(List<_Bill> bills, DateTime start, int count, int Function(DateTime d) index) {
      final out = List<double>.filled(count, 0);
      for (final b in bills) {
        final i = index(b.date);
        if (i >= 0 && i < count) out[i] += b.total;
      }
      return out;
    }

    if (_range == SalesRange.today) {
      final labels = [for (var h = 0; h < 24; h++) DateFormat('ha').format(DateTime(2000, 1, 1, h))];
      return (
        labels: labels,
        now: fill(_now, _cur.from, 24, (d) => d.hour),
        prev: fill(_prev, _old.from, 24, (d) => d.hour),
      );
    }
    if (_range == SalesRange.thisYear) {
      final count = DateTime.now().month;
      return (
        labels: [for (var m = 1; m <= count; m++) DateFormat('MMM').format(DateTime(2000, m))],
        now: fill(_now, _cur.from, count, (d) => d.month - 1),
        prev: fill(_prev, _old.from, count, (d) => d.month - 1),
      );
    }
    final days = _cur.to.difference(_cur.from).inDays;
    int dayIndex(DateTime start, DateTime d) => DateTime(d.year, d.month, d.day).difference(start).inDays;
    return (
      labels: [for (var i = 0; i < days; i++) DateFormat('MMM d').format(_cur.from.add(Duration(days: i)))],
      now: fill(_now, _cur.from, days, (d) => dayIndex(_cur.from, d)),
      prev: fill(_prev, _old.from, days, (d) => dayIndex(_old.from, d)),
    );
  }

  List<MapEntry<String, double>> _categories() {
    final m = <String, double>{};
    for (final b in _now) {
      b.byCategory.forEach((k, v) => m[k] = (m[k] ?? 0) + v);
    }
    final list = m.entries.where((e) => e.value > 0).toList()..sort((a, b) => b.value.compareTo(a.value));
    if (list.length <= 5) return list;
    final rest = list.skip(4).fold(0.0, (s, e) => s + e.value);
    return [...list.take(4), MapEntry('Others', rest)];
  }

  String _payLabel(_Bill b) => switch (b.payStatus) {
        'PAID' => 'Paid',
        'PARTIAL' => 'Partial',
        'UNPAID' => 'Unpaid',
        _ => b.due <= 0.005 ? 'Paid' : (b.paid > 0 ? 'Partial' : 'Unpaid'),
      };

  String _statusLabel(_Bill b) {
    if (b.status.contains('return')) return b.status == 'returned' ? 'Returned' : 'Part returned';
    return b.due <= 0.005 ? 'Completed' : 'Pending';
  }

  /* ───────── UI ───────── */

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(padding: EdgeInsets.symmetric(vertical: 60), child: Center(child: CircularProgressIndicator()));
    }
    if (_error != null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 40),
        child: Column(children: [
          const Icon(Icons.cloud_off_rounded, size: 36, color: _muted),
          const SizedBox(height: 8),
          Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: _muted)),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: load, child: const Text('Try again')),
        ]),
      );
    }

    final wide = MediaQuery.of(context).size.width >= 900;
    final kpis = [
      _Kpi('Total Sales', _rupee.format(_sum(_now)), Icons.shopping_cart_outlined, _green, const Color(0xFFDCFCE7),
          _sum(_now), _sum(_prev)),
      _Kpi('Total Bills', '${_now.length}', Icons.receipt_long_outlined, const Color(0xFF2563EB), const Color(0xFFDBEAFE),
          _now.length.toDouble(), _prev.length.toDouble()),
      _Kpi('Total Customers', '${_customers(_now)}', Icons.groups_outlined, const Color(0xFFEA580C), const Color(0xFFFFEDD5),
          _customers(_now).toDouble(), _customers(_prev).toDouble()),
      _Kpi('Average Bill Value', _rupee.format(_avg(_now)), Icons.currency_rupee_rounded, const Color(0xFF9333EA),
          const Color(0xFFF3E8FF), _avg(_now), _avg(_prev)),
    ];

    final kpiGrid = GridView.count(
      crossAxisCount: wide ? 4 : 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 10,
      crossAxisSpacing: 10,
      childAspectRatio: wide ? 2.4 : 1.45,
      children: [for (final k in kpis) _KpiCard(k, compact: !wide)],
    );
    final chart = _card(
      title: 'Sales Overview',
      icon: Icons.bar_chart_rounded,
      trailing: const Wrap(spacing: 10, children: [_Legend('This period', _green), _Legend('Previous', _prevBlue)]),
      child: SizedBox(height: 210, child: _LineChart(series: _series())),
    );
    final donut = _card(title: 'Sales by Category', icon: Icons.pie_chart_rounded, child: _categoryView());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        kpiGrid,
        const SizedBox(height: 12),
        if (wide)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(flex: 3, child: chart),
              const SizedBox(width: 12),
              Expanded(flex: 2, child: donut),
            ]),
          )
        else ...[
          chart,
          const SizedBox(height: 12),
          donut,
        ],
        const SizedBox(height: 12),
        _recentSales(),
      ],
    );
  }

  Widget _card({required String title, required IconData icon, Widget? trailing, required Widget child}) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            runSpacing: 6,
            children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 18, color: _ink),
                const SizedBox(width: 6),
                Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: _ink)),
              ]),
              if (trailing != null) trailing,
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }

  Widget _categoryView() {
    final cats = _categories();
    final total = cats.fold(0.0, (s, e) => s + e.value);
    if (total <= 0) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 30),
        child: Text('No sales in this period', textAlign: TextAlign.center, style: TextStyle(color: _muted)),
      );
    }
    final donut = SizedBox(
      width: 150,
      height: 150,
      child: CustomPaint(
        painter: _DonutPainter([for (var i = 0; i < cats.length; i++) (cats[i].value / total, _catColors[i % _catColors.length])]),
        child: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(compactRupees(_sum(_now)), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: _ink)),
            const Text('Total Sales', style: TextStyle(fontSize: 11, color: _muted)),
          ]),
        ),
      ),
    );
    final legend = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < cats.length; i++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: _catColors[i % _catColors.length], shape: BoxShape.circle)),
              const SizedBox(width: 8),
              Expanded(
                child: Text(cats[i].key, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: _ink)),
              ),
              const SizedBox(width: 8),
              Text('${(cats[i].value / total * 100).toStringAsFixed(1)}%',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: _ink)),
            ]),
          ),
      ],
    );
    return LayoutBuilder(builder: (context, c) {
      if (c.maxWidth < 330) return Column(children: [donut, const SizedBox(height: 12), legend]);
      return Row(children: [donut, const SizedBox(width: 16), Expanded(child: legend)]);
    });
  }

  Widget _recentSales() {
    final recent = _now.take(5).toList();
    final dateF = DateFormat('dd MMM yyyy');
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: _line)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 10, 8, 6),
            child: Row(children: [
              const Icon(Icons.format_list_bulleted_rounded, size: 18, color: _ink),
              const SizedBox(width: 6),
              const Expanded(child: Text('Recent Sales', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: _ink))),
              OutlinedButton.icon(
                onPressed: () => AppNavigation.toTab(context, AppTab.billing),
                iconAlignment: IconAlignment.end,
                icon: const Icon(Icons.arrow_forward_rounded, size: 16),
                label: const Text('View All'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: _ink,
                  visualDensity: VisualDensity.compact,
                  side: const BorderSide(color: _line),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
              ),
            ]),
          ),
          if (recent.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(14, 20, 14, 26),
              child: Text('No bills in this period', textAlign: TextAlign.center, style: TextStyle(color: _muted)),
            ),
          for (final b in recent)
            Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
              decoration: const BoxDecoration(border: Border(top: BorderSide(color: _line))),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(b.customer,
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: _ink)),
                      const SizedBox(height: 2),
                      Text('${b.number} · ${dateF.format(b.date)}',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: _muted)),
                      Text('${b.items} ${b.items == 1 ? 'item' : 'items'}', style: const TextStyle(fontSize: 11.5, color: _muted)),
                    ]),
                  ),
                  Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(_rupee.format(b.total), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: _ink)),
                    const SizedBox(height: 4),
                    Wrap(spacing: 4, children: [_chipFor(_payLabel(b)), _chipFor(_statusLabel(b))]),
                  ]),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _chipFor(String text) {
    final (fg, bg) = switch (text) {
      'Paid' || 'Completed' => (const Color(0xFF15803D), const Color(0xFFDCFCE7)),
      'Partial' || 'Pending' || 'Part returned' => (const Color(0xFFB45309), const Color(0xFFFEF3C7)),
      _ => (const Color(0xFFB91C1C), const Color(0xFFFEE2E2)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (text == 'Paid') ...[Icon(Icons.check_circle, size: 11, color: fg), const SizedBox(width: 3)],
        Text(text, style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: fg)),
      ]),
    );
  }
}

class _Kpi {
  final String label;
  final String value;
  final IconData icon;
  final Color color;
  final Color tint;
  final double now;
  final double prev;
  const _Kpi(this.label, this.value, this.icon, this.color, this.tint, this.now, this.prev);
}

class _KpiCard extends StatelessWidget {
  final _Kpi k;
  final bool compact;
  const _KpiCard(this.k, {required this.compact});

  @override
  Widget build(BuildContext context) {
    Widget change;
    if (k.prev <= 0) {
      change = Text(k.now > 0 ? 'New this period' : 'No sales yet',
          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10.5, color: _muted));
    } else {
      final pct = (k.now - k.prev) / k.prev * 100;
      final up = pct >= 0;
      change = Row(children: [
        Icon(up ? Icons.arrow_upward_rounded : Icons.arrow_downward_rounded, size: 12, color: up ? _up : _down),
        Text('${pct.abs().toStringAsFixed(1)}%', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: up ? _up : _down)),
        const SizedBox(width: 4),
        const Flexible(
          child: Text('vs previous period', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10.5, color: _muted)),
        ),
      ]);
    }
    final icon = Container(
      width: compact ? 32 : 48,
      height: compact ? 32 : 48,
      decoration: BoxDecoration(color: k.tint, shape: BoxShape.circle),
      child: Icon(k.icon, color: k.color, size: compact ? 17 : 24),
    );
    final text = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(k.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: _ink)),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(k.value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: _ink)),
        ),
        const SizedBox(height: 2),
        change,
      ],
    );
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _line),
      ),
      clipBehavior: Clip.antiAlias,
      child: Container(
        decoration: BoxDecoration(border: Border(left: BorderSide(color: k.color, width: 4))),
        padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
        child: compact
            ? Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Row(children: [
                  icon,
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(k.label,
                        maxLines: 2, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _ink, height: 1.2)),
                  ),
                ]),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(k.value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: _ink)),
                ),
                change,
              ])
            : Row(children: [icon, const SizedBox(width: 12), Expanded(child: text)]),
      ),
    );
  }
}

class _Legend extends StatelessWidget {
  final String text;
  final Color color;
  const _Legend(this.text, this.color);

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 9, height: 9, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 5),
        Text(text, style: const TextStyle(fontSize: 11.5, color: _ink)),
      ]);
}

class _LineChart extends StatelessWidget {
  final ({List<String> labels, List<double> now, List<double> prev}) series;
  const _LineChart({required this.series});

  @override
  Widget build(BuildContext context) => CustomPaint(painter: _LinePainter(series), size: Size.infinite);
}

class _LinePainter extends CustomPainter {
  final ({List<String> labels, List<double> now, List<double> prev}) s;
  _LinePainter(this.s);

  TextPainter _text(String t, {double size = 10, Color color = _muted}) =>
      TextPainter(text: TextSpan(text: t, style: TextStyle(fontSize: size, color: color)), textDirection: ui.TextDirection.ltr)
        ..layout();

  /// A round top value for the Y axis (e.g. 2L, 50k).
  double _niceMax(double v) {
    if (v <= 0) return 1000;
    final p = math.pow(10, (math.log(v) / math.ln10).floor()).toDouble();
    for (final m in [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
      if (v <= m * p) return m * p;
    }
    return 10 * p;
  }

  @override
  void paint(Canvas canvas, Size size) {
    final n = s.now.length;
    if (n == 0) return;
    final maxV = _niceMax([...s.now, ...s.prev].fold(0.0, math.max));
    const left = 42.0, bottom = 22.0, top = 6.0, right = 8.0;
    final w = size.width - left - right;
    final h = size.height - top - bottom;
    final grid = Paint()
      ..color = _line
      ..strokeWidth = 1;

    // Y grid + labels
    for (var i = 0; i <= 4; i++) {
      final y = top + h - h * i / 4;
      canvas.drawLine(Offset(left, y), Offset(left + w, y), grid);
      final t = _text(i == 0 ? '0' : compactRupees(maxV * i / 4, symbol: false));
      t.paint(canvas, Offset(left - t.width - 6, y - t.height / 2));
    }

    Offset pt(int i, double v) => Offset(left + (n == 1 ? w / 2 : w * i / (n - 1)), top + h - (v / maxV) * h);

    // X labels: about 5 evenly spaced
    final step = math.max(1, (n / 5).ceil());
    for (var i = 0; i < n; i += step) {
      final t = _text(s.labels[i]);
      final x = pt(i, 0).dx - t.width / 2;
      t.paint(canvas, Offset(x.clamp(0, size.width - t.width), top + h + 6));
    }

    // Previous period: dashed light blue
    final prevPaint = Paint()
      ..color = _prevBlue
      ..strokeWidth = 2
      ..style = PaintingStyle.stroke;
    for (var i = 0; i < n - 1 && i < s.prev.length - 1; i++) {
      final a = pt(i, s.prev[i]), b = pt(i + 1, s.prev[i + 1]);
      final len = (b - a).distance;
      for (double d = 0; d < len; d += 8) {
        final t1 = d / len, t2 = math.min(len, d + 4) / len;
        canvas.drawLine(Offset.lerp(a, b, t1)!, Offset.lerp(a, b, t2)!, prevPaint);
      }
    }

    // This period: green line with a soft fill
    final path = Path()..moveTo(pt(0, s.now[0]).dx, pt(0, s.now[0]).dy);
    for (var i = 1; i < n; i++) {
      path.lineTo(pt(i, s.now[i]).dx, pt(i, s.now[i]).dy);
    }
    final fill = Path.from(path)
      ..lineTo(pt(n - 1, 0).dx, top + h)
      ..lineTo(pt(0, 0).dx, top + h)
      ..close();
    canvas.drawPath(
      fill,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [_green.withValues(alpha: 0.22), _green.withValues(alpha: 0.02)],
        ).createShader(Rect.fromLTWH(left, top, w, h)),
    );
    canvas.drawPath(
      path,
      Paint()
        ..color = _green
        ..strokeWidth = 2.5
        ..style = PaintingStyle.stroke
        ..strokeJoin = StrokeJoin.round,
    );
    if (n <= 31) {
      final dot = Paint()..color = _green;
      for (var i = 0; i < n; i++) {
        canvas.drawCircle(pt(i, s.now[i]), 3, dot);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _LinePainter old) => old.s != s;
}

class _DonutPainter extends CustomPainter {
  final List<(double, Color)> parts;
  _DonutPainter(this.parts);

  @override
  void paint(Canvas canvas, Size size) {
    final r = math.min(size.width, size.height) / 2;
    const stroke = 26.0;
    final rect = Rect.fromCircle(center: size.center(Offset.zero), radius: r - stroke / 2);
    var start = -math.pi / 2;
    final gap = parts.length > 1 ? 0.03 : 0.0;
    for (final (share, color) in parts) {
      final sweep = share * 2 * math.pi;
      canvas.drawArc(
        rect,
        start + gap / 2,
        math.max(0.0, sweep - gap),
        false,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke,
      );
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter old) => true;
}

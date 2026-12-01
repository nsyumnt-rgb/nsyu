import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../features/reports/sales_dashboard.dart';
import '../services/supabase_service.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  final SupabaseService _supabaseService = SupabaseService();
  final NumberFormat _money = NumberFormat('#,##0.00');

  void _openReportViewer(String title, String endpoint, IconData icon, Color color) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _ReportModalViewer(
        title: title,
        endpoint: endpoint,
        icon: icon,
        color: color,
        supabaseService: _supabaseService,
        money: _money,
      ),
    );
  }

  final _dash = GlobalKey<SalesDashboardState>();

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.of(context).size.width >= 900;
    return Scaffold(
      backgroundColor: const Color(0xFFF6F8FA),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0,
        titleSpacing: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Color(0xFF0F172A)),
          onPressed: () => Navigator.pop(context),
        ),
        title: const Row(children: [
          Icon(Icons.insert_chart_rounded, color: Color(0xFF0F7A4A), size: 26),
          SizedBox(width: 8),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Sale Reports', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w800, fontSize: 18)),
              Text('Track and analyze your sales performance',
                  maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Color(0xFF64748B), fontSize: 11.5)),
            ]),
          ),
        ]),
      ),
      body: RefreshIndicator(
        onRefresh: () async => _dash.currentState?.load(),
        child: ListView(
          padding: EdgeInsets.fromLTRB(wide ? 24 : 14, 12, wide ? 24 : 14, 32),
          children: [
            Row(children: [
              Expanded(child: _rangeButton()),
              const SizedBox(width: 10),
              FilledButton.icon(
                onPressed: () => _dash.currentState?.exportCsv(),
                icon: const Icon(Icons.download_rounded, size: 18),
                label: Text(wide ? 'Export Report' : 'Export', style: const TextStyle(fontWeight: FontWeight.w700)),
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFF0F7A4A),
                  minimumSize: const Size(0, 44),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            SalesDashboard(key: _dash),
            const SizedBox(height: 22),
            const Text('Detailed Reports', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
            const SizedBox(height: 12),
            // Section 1: Sales Report
            _sectionHeader('Sales Report'),
            const SizedBox(height: 12),
            GridView.count(
              crossAxisCount: wide ? 4 : 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 2.1,
              children: [
                _reportCard(
                  title: 'Daily Sales',
                  icon: Icons.bar_chart_rounded,
                  iconColor: const Color(0xFF1D4ED8),
                  bgColor: const Color(0xFFEFF6FF),
                  onTap: () => _openReportViewer(
                      'Daily Sales Report', 'sales/daily', Icons.bar_chart_rounded, const Color(0xFF1D4ED8)),
                ),
                _reportCard(
                  title: 'Monthly Sales',
                  icon: Icons.calendar_month_rounded,
                  iconColor: const Color(0xFF0284C7),
                  bgColor: const Color(0xFFF0F9FF),
                  onTap: () => _openReportViewer(
                      'Monthly Sales Report', 'sales/monthly', Icons.calendar_month_rounded, const Color(0xFF0284C7)),
                ),
                _reportCard(
                  title: 'Product Wise',
                  icon: Icons.inventory_2_rounded,
                  iconColor: const Color(0xFF16A34A),
                  bgColor: const Color(0xFFF0FDF4),
                  onTap: () => _openReportViewer(
                      'Product-Wise Sales', 'sales/by-product', Icons.inventory_2_rounded, const Color(0xFF16A34A)),
                ),
                _reportCard(
                  title: 'Customer Wise',
                  icon: Icons.people_alt_rounded,
                  iconColor: const Color(0xFFEA580C),
                  bgColor: const Color(0xFFFFF7ED),
                  onTap: () => _openReportViewer(
                      'Customer-Wise Sales', 'sales/by-customer', Icons.people_alt_rounded, const Color(0xFFEA580C)),
                ),
              ],
            ),
            const SizedBox(height: 24),

            // Section 2: Purchase Report
            _sectionHeader('Purchase Report'),
            const SizedBox(height: 12),
            GridView.count(
              crossAxisCount: wide ? 4 : 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 2.1,
              children: [
                _reportCard(
                  title: 'Daily Purchase',
                  icon: Icons.insert_chart_outlined_rounded,
                  iconColor: const Color(0xFFDC2626),
                  bgColor: const Color(0xFFFEF2F2),
                  onTap: () => _openReportViewer('Daily Purchase Report', 'purchases/daily',
                      Icons.insert_chart_outlined_rounded, const Color(0xFFDC2626)),
                ),
                _reportCard(
                  title: 'Supplier Wise',
                  icon: Icons.local_shipping_rounded,
                  iconColor: const Color(0xFF2563EB),
                  bgColor: const Color(0xFFEFF6FF),
                  onTap: () => _openReportViewer('Supplier-Wise Purchases', 'purchases/by-supplier',
                      Icons.local_shipping_rounded, const Color(0xFF2563EB)),
                ),
              ],
            ),
            const SizedBox(height: 24),

            // Section 3: Inventory Report
            _sectionHeader('Inventory Report'),
            const SizedBox(height: 12),
            GridView.count(
              crossAxisCount: wide ? 4 : 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 2.1,
              children: [
                _reportCard(
                  title: 'Stock Summary',
                  icon: Icons.warehouse_rounded,
                  iconColor: const Color(0xFF0284C7),
                  bgColor: const Color(0xFFF0F9FF),
                  onTap: () => _openReportViewer('Stock Summary Report', 'inventory/stock-summary',
                      Icons.warehouse_rounded, const Color(0xFF0284C7)),
                ),
                _reportCard(
                  title: 'Low Stock',
                  icon: Icons.warning_amber_rounded,
                  iconColor: const Color(0xFFD97706),
                  bgColor: const Color(0xFFFFFBEB),
                  onTap: () => _openReportViewer(
                      'Low Stock Alerts', 'inventory/low-stock', Icons.warning_amber_rounded, const Color(0xFFD97706)),
                ),
                _reportCard(
                  title: 'Stock Movement',
                  icon: Icons.swap_vert_rounded,
                  iconColor: const Color(0xFF059669),
                  bgColor: const Color(0xFFECFDF5),
                  onTap: () => _openReportViewer(
                      'Stock Movement Audit', 'inventory/movement', Icons.swap_vert_rounded, const Color(0xFF059669)),
                ),
                _reportCard(
                  title: 'Stock Transfer',
                  icon: Icons.move_down_rounded,
                  iconColor: const Color(0xFF4F46E5),
                  bgColor: const Color(0xFFEEF2FF),
                  onTap: () => _openReportViewer(
                      'Shop Stock Transfers', 'inventory/transfers', Icons.move_down_rounded, const Color(0xFF4F46E5)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _rangeButton() {
    return StatefulBuilder(builder: (context, refresh) {
      final current = _dash.currentState?.range ?? SalesRange.last30;
      return PopupMenuButton<SalesRange>(
        initialValue: current,
        onSelected: (r) {
          _dash.currentState?.setRange(r);
          refresh(() {});
        },
        itemBuilder: (_) => [for (final r in SalesRange.values) PopupMenuItem(value: r, child: Text(r.label))],
        child: Container(
          height: 44,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: const Color(0xFFE2E8F0)),
          ),
          child: Row(children: [
            const Icon(Icons.calendar_month_outlined, size: 18, color: Color(0xFF0F172A)),
            const SizedBox(width: 8),
            Expanded(child: Text(current.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF0F172A)))),
            const Icon(Icons.keyboard_arrow_down_rounded, color: Color(0xFF0F172A)),
          ]),
        ),
      );
    });
  }

  Widget _sectionHeader(String title) {
    return Text(
      title.toUpperCase(),
      style: const TextStyle(
        fontSize: 12,
        letterSpacing: 0.6,
        fontWeight: FontWeight.w800,
        color: Color(0xFF64748B),
      ),
    );
  }

  Widget _reportCard({
    required String title,
    required IconData icon,
    required Color iconColor,
    required Color bgColor,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(12),
      elevation: 0,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFE2E8F0)),
            boxShadow: const [BoxShadow(color: Color(0x0A0F172A), blurRadius: 6, offset: Offset(0, 2))],
          ),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: bgColor,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF1E293B),
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const Icon(Icons.chevron_right_rounded, size: 18, color: Color(0xFF94A3B8)),
            ],
          ),
        ),
      ),
    );
  }
}

class _ReportModalViewer extends StatefulWidget {
  final String title;
  final String endpoint;
  final IconData icon;
  final Color color;
  final SupabaseService supabaseService;
  final NumberFormat money;

  const _ReportModalViewer({
    required this.title,
    required this.endpoint,
    required this.icon,
    required this.color,
    required this.supabaseService,
    required this.money,
  });

  @override
  State<_ReportModalViewer> createState() => _ReportModalViewerState();
}

/// One row in a report list.
class _ReportRow {
  final String title;
  final String subtitle;
  final String value;
  const _ReportRow(this.title, this.subtitle, this.value);
}

/// What a report tile loads from the API and how it is shown. The tile keys
/// ('sales/daily', …) map onto the API's real report routes
/// (/reports/sales, /reports/purchase, /reports/inventory, …).
class _ReportSpec {
  final String path; // under /api
  final String periodLabel;
  final Map<String, String> params;
  final List<MapEntry<String, String>> Function(Map data) summary;
  final List<_ReportRow> Function(dynamic data) rows;
  const _ReportSpec(this.path, this.periodLabel, this.params, this.summary, this.rows);
}

class _ReportModalViewerState extends State<_ReportModalViewer> {
  bool _loading = true;
  String? _error;
  dynamic _data;
  late final _ReportSpec? _spec = _specFor(widget.endpoint);

  static final _shortDate = DateFormat('dd MMM, hh:mm a');

  String _rs(dynamic v) {
    final n = v is num ? v : num.tryParse(v?.toString() ?? '') ?? 0;
    return '₹${widget.money.format(n)}';
  }

  static int _int(dynamic v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
  static Map _map(dynamic v) => v is Map ? v : const {};
  static List _list(dynamic v) => v is List ? v : const [];

  String _when(dynamic v) {
    final d = DateTime.tryParse(v?.toString() ?? '')?.toLocal();
    return d == null ? '' : _shortDate.format(d);
  }

  _ReportSpec? _specFor(String key) {
    final now = DateTime.now();
    // Exact local-midnight instants: a bare date would be read as UTC midnight
    // by the server and drop early-morning (IST) bills.
    String at(DateTime d) => d.toUtc().toIso8601String();
    final today = {'from': at(DateTime(now.year, now.month, now.day)), 'to': at(now)};
    final month = {'from': at(DateTime(now.year, now.month, 1)), 'to': at(now)};

    List<MapEntry<String, String>> salesSummary(Map d) {
      final s = _map(d['summary']);
      return [
        MapEntry('Total sales', _rs(s['total'])),
        MapEntry('Bills', '${_int(s['count'])}'),
        MapEntry('Received', _rs(s['paid'])),
        MapEntry('Due', _rs(s['due'])),
      ];
    }

    List<MapEntry<String, String>> purchaseSummary(Map d) {
      final s = _map(d['summary']);
      return [
        MapEntry('Total purchases', _rs(s['total'])),
        MapEntry('Purchases', '${_int(s['count'])}'),
        MapEntry('Paid', _rs(s['paid'])),
        MapEntry('Due', _rs(s['due'])),
      ];
    }

    List<MapEntry<String, String>> stockSummary(Map d) {
      final s = _map(d['summary']);
      return [
        MapEntry('Units in stock', '${_int(s['totalUnits'])}'),
        MapEntry('Stock value (sale)', _rs(s['totalSellValue'])),
        if (s['totalCostValue'] != null) MapEntry('Stock value (cost)', _rs(s['totalCostValue'])),
      ];
    }

    _ReportRow stockRow(dynamic l) {
      final p = _map(l['product']);
      return _ReportRow(
        '${p['name'] ?? 'Product'}',
        '${p['sku'] ?? ''} · ${_int(l['currentStock'])} in stock',
        _rs(l['sellValue']),
      );
    }

    // Same rule as the product cards: at or below the minimum, or 5 and under.
    bool low(dynamic l) => l['isLowStock'] == true || _int(l['currentStock']) <= 5;

    switch (key) {
      case 'sales/daily':
        return _ReportSpec('/reports/sales', 'Today', today, salesSummary, (d) {
          return [
            for (final s in _list(_map(d)['sales']))
              _ReportRow(
                '${s['invoice_number'] ?? 'Bill'} · ${_map(s['customer'])['name'] ?? 'Walk-in'}',
                '${_when(s['invoice_date'])} · ${s['payment_status'] ?? ''}',
                _rs(s['total_amount']),
              ),
          ];
        });
      case 'sales/monthly':
        return _ReportSpec('/reports/sales', 'This month', month, salesSummary, (d) {
          return [
            for (final t in _list(_map(d)['dailyTrends']).reversed)
              _ReportRow(
                '${t['label'] ?? t['date']}',
                '${_int(t['orderCount'])} bills · ${_int(t['quantitySold'])} units',
                _rs(t['salesAmount']),
              ),
          ];
        });
      case 'sales/by-product':
        return _ReportSpec('/reports/sales', 'This month', month, salesSummary, (d) {
          return [
            for (final p in _list(_map(d)['productSales']))
              _ReportRow(
                '${p['name']}',
                '${p['sku'] ?? ''} · ${_int(p['quantitySold'])} sold · ${_int(p['sharePercent'])}%',
                _rs(p['salesAmount']),
              ),
          ];
        });
      case 'sales/by-customer':
        return _ReportSpec('/reports/sales', 'This month', month, salesSummary, (d) {
          final byCustomer = <String, List<num>>{};
          for (final s in _list(_map(d)['sales'])) {
            final name = '${_map(s['customer'])['name'] ?? 'Walk-in'}';
            final acc = byCustomer.putIfAbsent(name, () => [0, 0, 0]);
            acc[0] += 1;
            acc[1] += num.tryParse('${s['total_amount']}') ?? 0;
            acc[2] += num.tryParse('${s['due_amount']}') ?? 0;
          }
          final entries = byCustomer.entries.toList()..sort((a, b) => b.value[1].compareTo(a.value[1]));
          return [
            for (final e in entries)
              _ReportRow(
                e.key,
                '${e.value[0]} ${e.value[0] == 1 ? 'bill' : 'bills'} · Due ${_rs(e.value[2])}',
                _rs(e.value[1]),
              ),
          ];
        });
      case 'purchases/daily':
        return _ReportSpec('/reports/purchase', 'Today', today, purchaseSummary, (d) {
          return [
            for (final p in _list(_map(d)['purchases']))
              _ReportRow(
                '${p['purchase_number'] ?? 'Purchase'} · ${_map(p['supplier'])['name'] ?? 'Supplier'}',
                '${_when(p['purchase_date'])} · Due ${_rs(p['due_amount'])}',
                _rs(p['total_amount']),
              ),
          ];
        });
      case 'purchases/by-supplier':
        return _ReportSpec('/reports/purchase', 'This month', month, purchaseSummary, (d) {
          return [
            for (final s in _list(_map(d)['bySupplier']))
              _ReportRow(
                '${s['name']}',
                '${_int(s['count'])} ${_int(s['count']) == 1 ? 'purchase' : 'purchases'}',
                _rs(s['total']),
              ),
          ];
        });
      case 'inventory/stock-summary':
        return _ReportSpec('/reports/inventory', 'Current stock', const {}, stockSummary, (d) {
          return [for (final l in _list(_map(d)['lines'])) stockRow(l)];
        });
      case 'inventory/low-stock':
        return _ReportSpec(
          '/reports/inventory',
          'Current stock',
          const {},
          (d) => [
            MapEntry('Low / out of stock', '${_list(d['lines']).where(low).length}'),
            MapEntry('Out of stock', '${_list(d['lines']).where((l) => _int(l['currentStock']) <= 0).length}'),
          ],
          (d) => [for (final l in _list(_map(d)['lines']).where(low)) stockRow(l)],
        );
      case 'inventory/movement':
        return _ReportSpec('/inventory/history', 'Latest 100', const {'limit': '100'}, (d) => const [], (d) {
          final list = d is List ? d : _list(_map(d)['history'] ?? _map(d)['transactions'] ?? _map(d)['rows']);
          return [
            for (final m in list)
              _ReportRow(
                '${_map(m['product'])['name'] ?? 'Product'}',
                [
                  '${m['type'] ?? ''}',
                  _when(m['createdAt'] ?? m['created_at']),
                  '${m['notes'] ?? ''}',
                ].where((x) => x.isNotEmpty).join(' · '),
                '${_int(m['signed_quantity']) > 0 ? '+' : ''}${_int(m['signed_quantity'])} → ${_int(m['balance_after'])}',
              ),
          ];
        });
      case 'inventory/transfers':
        return _ReportSpec(
          '/reports/wholesale',
          'All time',
          const {},
          (d) => [
            MapEntry('Transfers', '${_int(_map(d['summary'])['totalTransfers'])}'),
            MapEntry('Units moved', '${_int(_map(d['summary'])['totalTransferredUnits'])}'),
          ],
          (d) => [
            for (final t in _list(_map(d)['transfers']))
              _ReportRow(
                '${_map(t['product'])['name'] ?? 'Product'}',
                '${_map(t['fromShop'])['name'] ?? '?'} → ${_map(t['toShop'])['name'] ?? '?'} · ${_when(t['createdAt'] ?? t['created_at'])}',
                '${_int(t['quantity'])} units',
              ),
          ],
        );
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    final spec = _spec;
    if (spec == null) {
      setState(() {
        _loading = false;
        _error = 'This report is not available.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await widget.supabaseService.fetchApi(spec.path, params: spec.params);
      if (!mounted) return;
      setState(() {
        _data = res['data'] ?? res;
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

  @override
  Widget build(BuildContext context) {
    final spec = _spec;
    return Container(
      height: MediaQuery.of(context).size.height * 0.85,
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        children: [
          const SizedBox(height: 10),
          Container(
            width: 36,
            height: 4,
            decoration: BoxDecoration(
              color: const Color(0xFFCBD5E1),
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 8, 12),
            child: Row(
              children: [
                Icon(widget.icon, color: widget.color, size: 24),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.title,
                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                      ),
                      if (spec != null)
                        Text(spec.periodLabel, style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Refresh',
                  icon: const Icon(Icons.refresh_rounded, color: Color(0xFF64748B)),
                  onPressed: _loading ? null : _fetch,
                ),
                IconButton(
                  icon: const Icon(Icons.close, color: Color(0xFF64748B)),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ),
          const Divider(height: 1, color: Color(0xFFE2E8F0)),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: Color(0xFF1D4ED8)))
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Icon(Icons.error_outline, size: 36, color: Colors.red),
                              const SizedBox(height: 10),
                              Text(_error!,
                                  textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF64748B))),
                              const SizedBox(height: 12),
                              ElevatedButton(onPressed: _fetch, child: const Text('Retry')),
                            ],
                          ),
                        ),
                      )
                    : _buildContent(spec!),
          ),
        ],
      ),
    );
  }

  Widget _buildContent(_ReportSpec spec) {
    final summary = _data is Map ? spec.summary(_data as Map) : const <MapEntry<String, String>>[];
    final rows = spec.rows(_data);

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        if (summary.isNotEmpty)
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 2.4,
            children: [
              for (final e in summary)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(e.key, style: const TextStyle(fontSize: 11.5, color: Color(0xFF64748B))),
                      const SizedBox(height: 2),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          e.value,
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        const SizedBox(height: 12),
        if (rows.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 40),
            child: Column(
              children: [
                Icon(Icons.assessment_outlined, size: 44, color: Color(0xFF94A3B8)),
                SizedBox(height: 10),
                Text('No records for this period', style: TextStyle(color: Color(0xFF64748B))),
              ],
            ),
          )
        else
          for (final r in rows) ...[
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(r.title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
              subtitle: r.subtitle.isNotEmpty
                  ? Text(r.subtitle, style: const TextStyle(fontSize: 11.5, color: Color(0xFF64748B)))
                  : null,
              trailing: Text(
                r.value,
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: Color(0xFF0F172A)),
              ),
            ),
            const Divider(height: 1),
          ],
      ],
    );
  }
}

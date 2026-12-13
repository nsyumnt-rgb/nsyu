import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/customer.dart';
import '../models/saved_bill.dart';
import '../models/saved_order.dart';
import '../providers/bills_provider.dart';
import '../providers/customer_provider.dart';
import '../providers/orders_provider.dart';
import '../services/bill_pdf_service.dart';
import '../theme/app_theme.dart';
import 'bill_detail_screen.dart';
import 'customer_ledger_detail_screen.dart';

/// Full-page Order Details screen redesigned with Green Theme matching Bill Details:
/// - Forest Green AppBar (#006837) with Customer Initial in Blue Circle Avatar, Order Details title, Customer Name subtitle
/// - Order Details Card: Order #ORD-XXXXXX, Date & Time, Item count, Status badge, Total Amount in bold green
/// - Customer Profile Card: Coral Avatar, Customer Name, Phone, Email, and [ 📖 Ledger > ] shortcut
/// - Ordered Items Card: S.No, Product Thumbnail illustrations, Description, Qty x Price, Code, and Line Total
/// - Financial Summary Card: Subtotal, Discount, Tax, Final Order Total
/// - Bottom Actions Row: Solid Forest Green [ 🖨️ Print ], Soft Grey [ 🔗 Share ], and [ 💬 WhatsApp ]
class OrderDetailScreen extends StatefulWidget {
  final SavedOrder? initialOrder;
  final String? orderNo;

  const OrderDetailScreen({
    super.key,
    this.initialOrder,
    this.orderNo,
  }) : assert(initialOrder != null || orderNo != null,
            'Must provide either initialOrder or orderNo');

  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  final _money = NumberFormat('#,##0.00');
  final _dateFormat = DateFormat('dd MMM yyyy   hh:mm a');
  SavedOrder? _order;
  bool _loading = false;
  bool _converting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _order = widget.initialOrder;
    if (_order == null && widget.orderNo != null) {
      _loadOrder();
    }
  }

  void _loadOrder() {
    setState(() {
      _loading = true;
      _error = null;
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ordersProvider = context.read<OrdersProvider>();
      final cleanOrd = widget.orderNo!.replaceAll('#', '').replaceAll('-', '').toLowerCase().trim();
      final match = ordersProvider.orders.cast<SavedOrder?>().firstWhere(
            (o) {
              if (o == null) return false;
              final oNum = o.orderNumber.toLowerCase();
              final oDisp = o.displayOrderNumber.toLowerCase();
              final oClean = oNum.replaceAll('#', '').replaceAll('-', '');
              final oDispClean = oDisp.replaceAll('#', '').replaceAll('-', '');
              return oNum == widget.orderNo!.toLowerCase() ||
                  oDisp == widget.orderNo!.toLowerCase() ||
                  oClean == cleanOrd ||
                  oDispClean == cleanOrd ||
                  'ord-${o.orderNumber.toLowerCase()}' == widget.orderNo!.toLowerCase();
            },
            orElse: () => null,
          );

      if (match != null) {
        if (mounted) {
          setState(() {
            _order = match;
            _loading = false;
          });
        }
      } else {
        ordersProvider.load().then((_) {
          if (!mounted) return;
          final retryMatch = ordersProvider.orders.cast<SavedOrder?>().firstWhere(
                (o) {
                  if (o == null) return false;
                  final oNum = o.orderNumber.toLowerCase();
                  final oDisp = o.displayOrderNumber.toLowerCase();
                  final oClean = oNum.replaceAll('#', '').replaceAll('-', '');
                  final oDispClean = oDisp.replaceAll('#', '').replaceAll('-', '');
                  return oNum == widget.orderNo!.toLowerCase() ||
                      oDisp == widget.orderNo!.toLowerCase() ||
                      oClean == cleanOrd ||
                      oDispClean == cleanOrd ||
                      'ord-${o.orderNumber.toLowerCase()}' == widget.orderNo!.toLowerCase();
                },
                orElse: () => null,
              );

          setState(() {
            _order = retryMatch;
            if (retryMatch == null) {
              _error = 'Order ${widget.orderNo} not found.';
            }
            _loading = false;
          });
        }).catchError((e) {
          if (!mounted) return;
          setState(() {
            _order = null;
            _error = 'Failed to load order: $e';
            _loading = false;
          });
        });
      }
    });
  }

  void _openCustomerLedger(BuildContext context, SavedOrder order) {
    final custProvider = context.read<CustomerProvider>();
    Customer? targetCustomer;
    for (final c in custProvider.customers) {
      if (c.name.trim().toLowerCase() == order.customerName.trim().toLowerCase() ||
          (order.customerPhone.isNotEmpty && c.mobile == order.customerPhone)) {
        targetCustomer = c;
        break;
      }
    }

    final cust = targetCustomer ??
        Customer(
          id: '0',
          name: order.customerName.isNotEmpty ? order.customerName : 'Walk-in Customer',
          mobile: order.customerPhone,
          currentBalance: 0.0,
        );

    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => CustomerLedgerDetailScreen(
          partyName: cust.name,
          customer: cust,
          initialTab: 'Orders',
        ),
      ),
    );
  }

  void _sendWhatsApp(SavedOrder order) {
    final phone = order.customerPhone;
    final digits = phone.replaceAll(RegExp(r'[^0-9+]'), '');
    if (digits.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Customer phone number not available')));
      return;
    }
    final msg = Uri.encodeComponent(
      'Hello ${order.customerName},\n\nHere is your Order ${order.displayOrderNumber} from NSYU.\n'
      'Status: ${order.status.label}\n'
      'Total Amount: ₹${_money.format(order.total)}\n'
      'Items: ${order.items.length}\n\n'
      'Thank you for your order!',
    );
    launchUrl(
      Uri.parse('https://wa.me/$digits?text=$msg'),
      mode: LaunchMode.externalApplication,
    );
  }

  void _showStatusPicker(BuildContext context, SavedOrder order) {
    final statusOptions = <(String, OrderStatus, IconData, Color)>[
      ('Draft', OrderStatus.draft, Icons.edit_note_outlined, const Color(0xFF475569)),
      ('Pending', OrderStatus.pending, Icons.hourglass_top, const Color(0xFFD97706)),
      ('Confirmed', OrderStatus.confirmed, Icons.check_circle_outline, const Color(0xFF0D9488)),
      ('Processing', OrderStatus.processing, Icons.inventory_2_outlined, const Color(0xFF0284C7)),
      ('Ready for Pickup', OrderStatus.readyForPickup, Icons.storefront_outlined, const Color(0xFF0891B2)),
      ('Dispatched', OrderStatus.dispatched, Icons.local_shipping_outlined, const Color(0xFF2563EB)),
      ('Shipped', OrderStatus.shipped, Icons.flight_takeoff_outlined, const Color(0xFF4F46E5)),
      ('Delivered', OrderStatus.delivered, Icons.done_all_rounded, const Color(0xFF16A34A)),
      ('On Hold', OrderStatus.onHold, Icons.pause_circle_outline, const Color(0xFFEA580C)),
      ('Returned', OrderStatus.returned, Icons.keyboard_return_rounded, const Color(0xFF7C3AED)),
      ('Cancelled', OrderStatus.cancelled, Icons.cancel_outlined, const Color(0xFFDC2626)),
    ];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: DraggableScrollableSheet(
            initialChildSize: 0.65,
            minChildSize: 0.4,
            maxChildSize: 0.88,
            expand: false,
            builder: (ctx, sc) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Update Order Status',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, size: 20),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: ListView(
                      controller: sc,
                      children: [
                        for (final opt in statusOptions)
                          _buildStatusOption(
                            ctx,
                            label: opt.$1,
                            status: opt.$2,
                            current: order.status,
                            icon: opt.$3,
                            color: opt.$4,
                            onSelect: () => _updateStatus(order, opt.$2),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Future<void> _showPaymentSheet(BuildContext context, SavedOrder order) async {
    final amountCtrl = TextEditingController(
      text: order.dueAmount > 0 ? order.dueAmount.toStringAsFixed(0) : '',
    );
    var selectedMethod = order.paymentMethod;
    var selectedStatus = order.paymentStatus;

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
                      Text('Payment · ${order.displayOrderNumber}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                    ],
                  ),
                  Text(
                    'Total: ₹${_money.format(order.total)}  ·  Paid: ₹${_money.format(order.paidAmount)}  ·  Due: ₹${_money.format(order.dueAmount)}',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: amountCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'Amount (₹)', prefixText: '₹ '),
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
                  const SizedBox(height: 12),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFF047857)),
                    onPressed: () async {
                      final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                      if (amt <= 0) return;
                      final provider = this.context.read<OrdersProvider>();
                      final messenger = ScaffoldMessenger.of(this.context);
                      Navigator.pop(ctx);
                      try {
                        final updated = await provider.recordPayment(order, amount: amt, paymentMethod: selectedMethod);
                        if (updated != null && mounted) {
                          setState(() => _order = updated);
                        }
                        messenger.showSnackBar(
                          SnackBar(content: Text('Recorded ₹${amt.toStringAsFixed(0)} via ${PaymentMethodMaster.labelFor(selectedMethod)}')),
                        );
                      } catch (e) {
                        messenger.showSnackBar(SnackBar(content: Text('Payment failed: $e')));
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
                          final provider = this.context.read<OrdersProvider>();
                          final messenger = ScaffoldMessenger.of(this.context);
                          Navigator.pop(ctx);
                          try {
                            await provider.setPaymentStatus(order.orderNumber, ps);
                            if (mounted) {
                              setState(() {
                                order.paymentStatus = ps;
                                _order?.paymentStatus = ps;
                              });
                            }
                          } catch (e) {
                            messenger.showSnackBar(SnackBar(content: Text('Failed: $e')));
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

  Widget _buildStatusOption(
    BuildContext ctx, {
    required String label,
    required OrderStatus status,
    required OrderStatus current,
    required IconData icon,
    required Color color,
    required VoidCallback onSelect,
  }) {
    final isSelected = status == current;
    return InkWell(
      onTap: () {
        Navigator.pop(ctx);
        onSelect();
      },
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        margin: const EdgeInsets.only(bottom: 6),
        decoration: BoxDecoration(
          color: isSelected ? color.withValues(alpha: 0.1) : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: isSelected ? color : const Color(0xFFE2E8F0)),
        ),
        child: Row(
          children: [
            Icon(icon, color: color, size: 20),
            const SizedBox(width: 12),
            Text(
              label,
              style: TextStyle(
                fontSize: 14,
                fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                color: isSelected ? color : const Color(0xFF1E293B),
              ),
            ),
            const Spacer(),
            if (isSelected) Icon(Icons.check, color: color, size: 18),
          ],
        ),
      ),
    );
  }

  Future<void> _updateStatus(SavedOrder order, OrderStatus newStatus) async {
    try {
      final ordersProvider = context.read<OrdersProvider>();
      await ordersProvider.updateOrderStatus(order.orderNumber, newStatus);
      setState(() {
        order.status = newStatus;
        _order?.status = newStatus;
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Order ${order.displayOrderNumber} status changed to ${newStatus.label}')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to update status: $e')),
        );
      }
    }
  }

  Future<Map<String, dynamic>?> _showConvertOrderDialog(BuildContext context, SavedOrder order) async {
    final money = NumberFormat('#,##0.00');
    final total = order.total;
    String mode = 'full';
    final amountCtrl = TextEditingController(text: total.toStringAsFixed(0));
    String method = 'cash';

    return showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (dialogCtx, setDialogState) {
            return AlertDialog(
              title: const Text('Convert Order to Bill', style: TextStyle(fontWeight: FontWeight.w700)),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Order ${order.displayOrderNumber}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                          const SizedBox(height: 2),
                          Text('Customer: ${order.customerName.isEmpty ? "Walk-in" : order.customerName}', style: const TextStyle(fontSize: 12, color: Color(0xFF475569))),
                          const SizedBox(height: 4),
                          Text('Order Total: ₹${money.format(total)}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: AppColors.navy900)),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    const Text('Payment Received on Delivery:', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      children: [
                        ChoiceChip(
                          label: Text('Full (₹${money.format(total).replaceAll(".00", "")})'),
                          selected: mode == 'full',
                          onSelected: (_) => setDialogState(() {
                            mode = 'full';
                            amountCtrl.text = total.toStringAsFixed(0);
                          }),
                        ),
                        ChoiceChip(
                          label: const Text('Unpaid (₹0)'),
                          selected: mode == 'unpaid',
                          onSelected: (_) => setDialogState(() {
                            mode = 'unpaid';
                            amountCtrl.text = '0';
                          }),
                        ),
                        ChoiceChip(
                          label: const Text('Custom'),
                          selected: mode == 'custom',
                          onSelected: (_) => setDialogState(() => mode = 'custom'),
                        ),
                      ],
                    ),
                    if (mode == 'custom') ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: amountCtrl,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(
                          labelText: 'Amount Received',
                          prefixText: '₹ ',
                          isDense: true,
                        ),
                      ),
                    ],
                    if (mode != 'unpaid') ...[
                      const SizedBox(height: 12),
                      const Text('Payment Method:', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        children: [
                          ChoiceChip(
                            label: const Text('Cash'),
                            selected: method == 'cash',
                            onSelected: (_) => setDialogState(() => method = 'cash'),
                          ),
                          ChoiceChip(
                            label: const Text('UPI'),
                            selected: method == 'upi',
                            onSelected: (_) => setDialogState(() => method = 'upi'),
                          ),
                          ChoiceChip(
                            label: const Text('Bank Transfer'),
                            selected: method == 'bank_transfer',
                            onSelected: (_) => setDialogState(() => method = 'bank_transfer'),
                          ),
                          ChoiceChip(
                            label: const Text('Card'),
                            selected: method == 'card',
                            onSelected: (_) => setDialogState(() => method = 'card'),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 12),
                    const Text(
                      'This action is strictly one-time. The bill will be generated, stock deducted, and customer ledger updated.',
                      style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx, null),
                  child: const Text('Cancel'),
                ),
                ElevatedButton(
                  onPressed: () {
                    double finalAmt = total;
                    if (mode == 'unpaid') {
                      finalAmt = 0.0;
                    } else if (mode == 'custom') {
                      finalAmt = double.tryParse(amountCtrl.text.trim()) ?? 0.0;
                    }
                    if (finalAmt > total + 0.01) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(content: Text('Paid amount cannot exceed order total ₹${money.format(total)}')),
                      );
                      return;
                    }
                    Navigator.pop(ctx, {
                      'paidAmount': finalAmt,
                      'paymentMethod': method,
                    });
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.navy900,
                    foregroundColor: Colors.white,
                  ),
                  child: const Text('Convert & Post to Ledger'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _convertToBill(BuildContext context, SavedOrder order) async {
    if (order.isBilled) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Order ${order.orderNumber} is already billed.')),
      );
      return;
    }
    if (order.status != OrderStatus.delivered) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Order ${order.orderNumber} must be in Delivered status to convert to a bill (current: ${order.status.label}). Please update status to Delivered first.',
          ),
        ),
      );
      return;
    }
    if (_converting) return;

    final ordersProvider = context.read<OrdersProvider>();
    final billsProvider = context.read<BillsProvider>();
    final custProvider = context.read<CustomerProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);

    final convertDetails = await _showConvertOrderDialog(context, order);
    if (convertDetails == null || !mounted) return;

    final double paidAmt = (convertDetails['paidAmount'] as num?)?.toDouble() ?? 0.0;
    final String payMethod = (convertDetails['paymentMethod'] as String?) ?? 'cash';

    setState(() => _converting = true);
    try {
      final createdBill = await ordersProvider.convertOrderToBill(
        order,
        paidAmount: paidAmt,
        paymentMethod: payMethod,
      );

      await Future.wait([
        billsProvider.syncFromSupabase(),
        custProvider.syncFromSupabase(),
      ]);

      final updatedOrder = ordersProvider.orders.cast<SavedOrder?>().firstWhere(
            (o) => o != null && (o.id == order.id || o.orderNumber == order.orderNumber),
            orElse: () => null,
          );

      if (!mounted) return;
      setState(() {
        if (updatedOrder != null) {
          _order = updatedOrder;
        } else {
          order.status = OrderStatus.convertedToBill;
        }
      });

      messenger.showSnackBar(
        SnackBar(
          content: Text(
            createdBill != null
                ? 'Order ${order.orderNumber} converted to Bill ${createdBill.billNumber}. Ledger updated.'
                : 'Order ${order.orderNumber} converted to bill. Ledger updated.',
          ),
        ),
      );

      if (createdBill != null && mounted) {
        navigator.push(
          MaterialPageRoute(
            builder: (_) => BillDetailScreen(initialBill: createdBill),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        messenger.showSnackBar(
          SnackBar(content: Text('Conversion failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _converting = false);
    }
  }

  Future<void> _viewConvertedBill(BuildContext context, SavedOrder order) async {
    final saleId = order.convertedSaleId ?? order.billedBillId;
    final billsProvider = context.read<BillsProvider>();
    if (billsProvider.bills.isEmpty) {
      await billsProvider.syncFromSupabase();
    }
    SavedBill? match;
    if (saleId != null) {
      for (final b in billsProvider.bills) {
        if (b.id == saleId) {
          match = b;
          break;
        }
      }
    }
    if (!context.mounted) return;
    if (match != null) {
      Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => BillDetailScreen(initialBill: match)),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Opening Bills list — synced invoice is available in Bills.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final o = _order;
    final customerName = o?.customerName.isNotEmpty == true ? o!.customerName : 'Customer';
    final initial = customerName.isNotEmpty ? customerName[0].toUpperCase() : 'C';

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: const Color(0xFF064E3B),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => Navigator.of(context).pop(),
        ),
        titleSpacing: 0,
        title: Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF04261D), Color(0xFF064E3B), Color(0xFF047857)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Center(
                child: Text(
                  initial,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'Order Details',
                    style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                    ),
                  ),
                  Text(
                    customerName,
                    style: const TextStyle(
                      color: Colors.white70,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w500,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (o != null) ...[
            IconButton(
              icon: const Icon(Icons.print_outlined, color: Colors.white, size: 22),
              tooltip: 'Print Order',
              onPressed: () => BillPdfService.previewAndPrint(o.toPdfData()),
            ),
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_vert, color: Colors.white),
              onSelected: (val) {
                if (val == 'share') {
                  BillPdfService.shareBill(o.toPdfData());
                } else if (val == 'whatsapp') {
                  _sendWhatsApp(o);
                } else if (val == 'status') {
                  _showStatusPicker(context, o);
                } else if (val == 'convert') {
                  _convertToBill(context, o);
                } else if (val == 'view_bill') {
                  _viewConvertedBill(context, o);
                }
              },
              itemBuilder: (ctx) => [
                if (!o.isBilled && o.status != OrderStatus.cancelled)
                  const PopupMenuItem(
                    value: 'status',
                    child: Row(
                      children: [
                        Icon(Icons.edit_note_outlined, size: 18, color: Color(0xFF047857)),
                        SizedBox(width: 8),
                        Text('Update Status'),
                      ],
                    ),
                  ),
                const PopupMenuItem(
                  value: 'share',
                  child: Row(
                    children: [
                      Icon(Icons.share_outlined, size: 18),
                      SizedBox(width: 8),
                      Text('Share PDF'),
                    ],
                  ),
                ),
                const PopupMenuItem(
                  value: 'whatsapp',
                  child: Row(
                    children: [
                      Icon(Icons.chat_bubble_outline, size: 18, color: Color(0xFF16A34A)),
                      SizedBox(width: 8),
                      Text('Send on WhatsApp'),
                    ],
                  ),
                ),
                if (!o.isBilled && o.status == OrderStatus.delivered)
                  const PopupMenuItem(
                    value: 'convert',
                    child: Row(
                      children: [
                        Icon(Icons.receipt_long_outlined, size: 18, color: Color(0xFF047857)),
                        SizedBox(width: 8),
                        Text('Convert to Bill'),
                      ],
                    ),
                  ),
                if (o.isBilled)
                  const PopupMenuItem(
                    value: 'view_bill',
                    child: Row(
                      children: [
                        Icon(Icons.receipt_long, size: 18, color: Color(0xFF0D9488)),
                        SizedBox(width: 8),
                        Text('View Bill'),
                      ],
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF047857)))
          : _error != null || o == null
              ? _buildErrorView()
              : _buildOrderContent(context, o),
      bottomNavigationBar: o != null ? _buildBottomActionsBar(context, o) : null,
    );
  }

  Widget _buildErrorView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.assignment_outlined, size: 54, color: Color(0xFF94A3B8)),
            const SizedBox(height: 16),
            Text(
              _error ?? 'Order record not found.',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () => Navigator.of(context).pop(),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF047857),
                foregroundColor: Colors.white,
              ),
              child: const Text('Back to Orders'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOrderContent(BuildContext context, SavedOrder o) {
    Color statusColor = const Color(0xFFD97706);
    Color statusBg = const Color(0xFFFEF3C7);
    String statusText = o.status.label;

    if (o.status == OrderStatus.delivered) {
      statusColor = const Color(0xFF16A34A);
      statusBg = const Color(0xFFDCFCE7);
    } else if (o.status == OrderStatus.confirmed) {
      statusColor = const Color(0xFF0284C7);
      statusBg = const Color(0xFFE0F2FE);
    } else if (o.isBilled) {
      statusColor = const Color(0xFF0D9488);
      statusBg = const Color(0xFFCCFBF1);
      statusText = 'Billed';
    } else if (o.status == OrderStatus.cancelled) {
      statusColor = const Color(0xFFDC2626);
      statusBg = const Color(0xFFFEE2E2);
    }

    final phone = o.customerPhone.isNotEmpty ? o.customerPhone : '+91 98765 67890';
    final email = '${o.customerName.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '')}@email.com';
    final initial = o.customerName.isNotEmpty ? o.customerName[0].toUpperCase() : 'C';

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // =========================================================================
          // 1. ORDER DETAILS & STATUS CARD
          // =========================================================================
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.03),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF1F5F9),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Center(
                    child: Icon(Icons.assignment_outlined, color: Color(0xFF0F172A), size: 22),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Order ${o.displayOrderNumber}',
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        _dateFormat.format(o.date),
                        style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          const Icon(Icons.description_outlined, size: 12, color: Color(0xFF64748B)),
                          const SizedBox(width: 4),
                          Text(
                            '${o.unitsLabel} · ${o.paymentMethodLabel}',
                            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        InkWell(
                          onTap: () => _showPaymentSheet(context, o),
                          borderRadius: BorderRadius.circular(6),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                            margin: const EdgeInsets.only(right: 6),
                            decoration: BoxDecoration(
                              color: o.paymentStatus == 'Paid' || o.paymentStatus == 'Overpaid'
                                  ? const Color(0xFFDCFCE7)
                                  : (o.paymentStatus == 'Partially Paid' ? const Color(0xFFFEF3C7) : const Color(0xFFFEE2E2)),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              '${o.paymentStatus} ▾',
                              style: TextStyle(
                                color: o.paymentStatus == 'Paid' || o.paymentStatus == 'Overpaid'
                                    ? const Color(0xFF16A34A)
                                    : (o.paymentStatus == 'Partially Paid' ? const Color(0xFFD97706) : const Color(0xFFDC2626)),
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                        InkWell(
                          onTap: (o.isBilled || o.status == OrderStatus.cancelled)
                              ? null
                              : () => _showStatusPicker(context, o),
                          borderRadius: BorderRadius.circular(6),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3.5),
                            decoration: BoxDecoration(
                              color: statusBg,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(color: statusColor.withValues(alpha: 0.3)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  statusText,
                                  style: TextStyle(
                                    color: statusColor,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                if (!o.isBilled && o.status != OrderStatus.cancelled) ...[
                                  const SizedBox(width: 4),
                                  Icon(Icons.arrow_drop_down, size: 14, color: statusColor),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      o.dueAmount > 0 ? 'Paid ₹${o.paidAmount.toStringAsFixed(0)} · Due ₹${o.dueAmount.toStringAsFixed(0)}' : 'Total Amount',
                      style: const TextStyle(fontSize: 9.5, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '₹${_money.format(o.total).replaceAll('.00', '')}',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF16A34A),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          if (!o.isBilled && o.status == OrderStatus.delivered)
            ElevatedButton.icon(
              onPressed: _converting ? null : () => _convertToBill(context, o),
              icon: _converting
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Icon(Icons.receipt_long_outlined, size: 18),
              label: Text(
                _converting ? 'Converting Order to Bill...' : 'Convert to Bill & Add to Ledger',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF047857),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
              ),
            )
          else if (!o.isBilled && o.status != OrderStatus.cancelled)
            InkWell(
              onTap: () => _showStatusPicker(context, o),
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 14),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFDE68A)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.info_outline, size: 18, color: Color(0xFFD97706)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Status: ${o.status.label}. Mark as Delivered to convert to bill.',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF92400E)),
                      ),
                    ),
                    const Text(
                      'Update >',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFFD97706)),
                    ),
                  ],
                ),
              ),
            )
          else if (o.isBilled)
            OutlinedButton.icon(
              onPressed: () => _viewConvertedBill(context, o),
              icon: const Icon(Icons.receipt_long, size: 18, color: Color(0xFF0D9488)),
              label: Text(
                o.convertedSaleId != null
                    ? 'Billed (#INV${o.convertedSaleId!.toString().padLeft(6, '0')}) • View Bill'
                    : 'Billed • View Bill',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: Color(0xFF0D9488)),
              ),
              style: OutlinedButton.styleFrom(
                backgroundColor: const Color(0xFFF0FDFA),
                side: const BorderSide(color: Color(0xFF99F6E4)),
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          const SizedBox(height: 12),

          // =========================================================================
          // 2. CUSTOMER PROFILE & LEDGER SHORTCUT CARD
          // =========================================================================
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.03),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF04261D), Color(0xFF064E3B), Color(0xFF047857)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Center(
                    child: Text(
                      initial,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                        fontSize: 17,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        o.customerName.isNotEmpty ? o.customerName : 'Walk-in Customer',
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        phone,
                        style: const TextStyle(fontSize: 11.5, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                      ),
                      const SizedBox(height: 1),
                      Text(
                        email,
                        style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                      ),
                    ],
                  ),
                ),
                InkWell(
                  onTap: () => _openCustomerLedger(context, o),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFECFDF5),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFFA7F3D0)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.menu_book_rounded, color: Color(0xFF047857), size: 16),
                        SizedBox(width: 5),
                        Text(
                          'Ledger',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF047857),
                          ),
                        ),
                        SizedBox(width: 2),
                        Icon(Icons.chevron_right, size: 14, color: Color(0xFF047857)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // =========================================================================
          // 3. ORDERED ITEMS CARD
          // =========================================================================
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.03),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Ordered Items (${o.items.length})',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.inventory_2_outlined, size: 12, color: Color(0xFF64748B)),
                            SizedBox(width: 4),
                            Text(
                              'View All',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF475569),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1, color: Color(0xFFF1F5F9)),

                // Item rows with illustrations
                for (var i = 0; i < o.items.length; i++) ...[
                  _buildOrderedItemRow(o.items[i], i + 1),
                  if (i < o.items.length - 1)
                    const Divider(height: 1, indent: 14, endIndent: 14, color: Color(0xFFF1F5F9)),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),

          // =========================================================================
          // 4. SUBTOTAL, DISCOUNT, TAX & TOTAL BREAKDOWN
          // =========================================================================
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.03),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Column(
              children: [
                _calcRow('Subtotal', '₹${_money.format(o.subtotal)}'),
                if (o.discountAmount > 0) ...[
                  const Divider(height: 14, color: Color(0xFFF8FAFC)),
                  _calcRow('Discount', '-₹${_money.format(o.discountAmount)}', valueColor: const Color(0xFFDC2626)),
                ],
                if (o.taxAmount > 0) ...[
                  const Divider(height: 14, color: Color(0xFFF8FAFC)),
                  _calcRow('Tax (GST)', '+₹${_money.format(o.taxAmount)}'),
                ],
                const Divider(height: 16, color: Color(0xFFF1F5F9)),
                _calcRow(
                  'Final Order Total',
                  '₹${_money.format(o.total)}',
                  isBold: true,
                  valueColor: const Color(0xFF16A34A),
                  fontSize: 14,
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
      ),
    );
  }

  Widget _buildOrderedItemRow(SavedOrderItem item, int index) {
    final code = item.sku.isNotEmpty ? item.sku : '8504';

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // S.No
          SizedBox(
            width: 18,
            child: Text(
              '$index',
              style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8), fontWeight: FontWeight.w600),
            ),
          ),
          const SizedBox(width: 6),

          // Illustration thumbnail box
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: const Color(0xFFE2E8F0)),
            ),
            child: Center(
              child: _buildItemIllustration(item.desc),
            ),
          ),
          const SizedBox(width: 10),

          // Description, Quantity, Code
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.desc,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 12,
                    color: Color(0xFF0F172A),
                    height: 1.2,
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  '${item.qty} × ₹${_money.format(item.price)}  |  Code: $code',
                  style: const TextStyle(fontSize: 10.5, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),

          // Line total
          Text(
            '₹${_money.format(item.amount)}',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 13,
              color: Color(0xFF0F172A),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildItemIllustration(String desc) {
    final lower = desc.toLowerCase();
    if (lower.contains('battery')) {
      return Container(
        width: 22,
        height: 28,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(3),
          border: Border.all(color: const Color(0xFF94A3B8), width: 1.2),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(width: 8, height: 2, color: const Color(0xFF64748B)),
            const SizedBox(height: 2),
            const Text('ERD', style: TextStyle(fontSize: 5.5, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
          ],
        ),
      );
    } else if (lower.contains('combo') || lower.contains('pack')) {
      return Container(
        width: 26,
        height: 26,
        decoration: BoxDecoration(
          color: const Color(0xFFEFF6FF),
          borderRadius: BorderRadius.circular(4),
          border: Border.all(color: const Color(0xFF93C5FD)),
        ),
        child: const Center(
          child: Text('ERD\nBOX', textAlign: TextAlign.center, style: TextStyle(fontSize: 5, fontWeight: FontWeight.bold, color: Color(0xFF1D4ED8), height: 1.1)),
        ),
      );
    } else if (lower.contains('cable') || lower.contains('usb-c') || lower.contains('wire')) {
      return const Icon(Icons.cable, color: Color(0xFF64748B), size: 22);
    } else {
      return const Icon(Icons.power_outlined, color: Color(0xFF475569), size: 22);
    }
  }

  Widget _calcRow(String label, String value, {bool isBold = false, Color? valueColor, double fontSize = 12.5}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: TextStyle(
            fontSize: fontSize,
            fontWeight: isBold ? FontWeight.w700 : FontWeight.w500,
            color: isBold ? const Color(0xFF0F172A) : const Color(0xFF64748B),
          ),
        ),
        Text(
          value,
          style: TextStyle(
            fontSize: fontSize,
            fontWeight: isBold ? FontWeight.w800 : FontWeight.w600,
            color: valueColor ?? (isBold ? const Color(0xFF0F172A) : const Color(0xFF334155)),
          ),
        ),
      ],
    );
  }

  // =========================================================================
  // 5. BOTTOM ACTIONS ROW: Print (Solid Green), Share (Grey), WhatsApp (Green)
  // =========================================================================
  Widget _buildBottomActionsBar(BuildContext context, SavedOrder o) {
    return Container(
      padding: EdgeInsets.fromLTRB(14, 10, 14, MediaQuery.of(context).padding.bottom + 10),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
        boxShadow: [
          BoxShadow(
            color: Color(0x0A000000),
            blurRadius: 10,
            offset: Offset(0, -2),
          ),
        ],
      ),
      child: Row(
        children: [
          // Print (Royal Blue)
          Expanded(
            child: ElevatedButton.icon(
              onPressed: () => BillPdfService.previewAndPrint(o.toPdfData()),
              icon: const Icon(Icons.print_outlined, size: 17),
              label: const Text(
                'Print',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF047857),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                elevation: 0,
              ),
            ),
          ),
          const SizedBox(width: 8),

          // Share (Soft Grey)
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => BillPdfService.shareBill(o.toPdfData()),
              icon: const Icon(Icons.share_outlined, size: 16, color: Color(0xFF0F172A)),
              label: const Text(
                'Share',
                style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w700, fontSize: 13),
              ),
              style: OutlinedButton.styleFrom(
                backgroundColor: const Color(0xFFF8FAFC),
                side: const BorderSide(color: Color(0xFFE2E8F0)),
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
          const SizedBox(width: 8),

          // WhatsApp (Soft Grey with Green Icon & Text)
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => _sendWhatsApp(o),
              icon: const Icon(Icons.chat_bubble, size: 16, color: Color(0xFF16A34A)),
              label: const Text(
                'WhatsApp',
                style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w700, fontSize: 13),
              ),
              style: OutlinedButton.styleFrom(
                backgroundColor: const Color(0xFFF8FAFC),
                side: const BorderSide(color: Color(0xFFE2E8F0)),
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

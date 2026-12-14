import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import 'portal_addresses_screen.dart';
import 'portal_order_confirmation_screen.dart';

/// Screen 8: Full E-Commerce Checkout:
/// Customer Details, Saved Addresses + inline Add Address, Shop Fulfilment Methods,
/// Shop Payment Methods, Coupon Code, Summary & Transactional Place Order.
class PortalCheckoutScreen extends StatefulWidget {
  final String? initialCouponCode;
  final double initialCouponDiscount;

  const PortalCheckoutScreen({
    super.key,
    this.initialCouponCode,
    this.initialCouponDiscount = 0,
  });

  @override
  State<PortalCheckoutScreen> createState() => _PortalCheckoutScreenState();
}

class _PortalCheckoutScreenState extends State<PortalCheckoutScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  final TextEditingController _noteCtrl = TextEditingController();
  final TextEditingController _couponCtrl = TextEditingController();
  final TextEditingController _payRefCtrl = TextEditingController();

  bool _loading = true;
  bool _submitting = false;
  bool _applyingCoupon = false;
  String? _error;

  Map<String, dynamic>? _options;
  List<Map<String, dynamic>> _addresses = [];
  int? _selectedAddressId;
  String _deliveryType = 'delivery';
  String _paymentMethod = 'cod';
  String? _appliedCouponCode;
  double _couponDiscount = 0;

  // Retained across network retries so repeated clicks never create duplicate orders
  late final String _clientRequestId;

  @override
  void initState() {
    super.initState();
    _clientRequestId = const Uuid().v4();
    if (widget.initialCouponCode != null && widget.initialCouponCode!.isNotEmpty) {
      _couponCtrl.text = widget.initialCouponCode!;
      _appliedCouponCode = widget.initialCouponCode!;
      _couponDiscount = widget.initialCouponDiscount;
    }
    _loadOptions();
  }

  @override
  void dispose() {
    _noteCtrl.dispose();
    _couponCtrl.dispose();
    _payRefCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadOptions() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await context.read<CustomerPortalProvider>().refreshCart();
      final opts = await _service.getCheckoutOptions();
      if (!mounted) return;
      final addrs = ((opts['addresses'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      final delivMethods = ((opts['deliveryMethods'] as List?) ?? []).cast<Map>();
      final payMethods = ((opts['paymentMethods'] as List?) ?? []).cast<Map>();

      int? defAddrId;
      for (final a in addrs) {
        if (a['is_default'] == true) {
          defAddrId = parseInt(a['id']);
          break;
        }
      }
      defAddrId ??= addrs.isNotEmpty ? parseInt(addrs.first['id']) : null;

      setState(() {
        _options = opts;
        _addresses = addrs;
        _selectedAddressId = defAddrId;
        if (delivMethods.isNotEmpty) {
          _deliveryType = delivMethods.first['id']?.toString() ?? 'delivery';
        }
        if (payMethods.isNotEmpty) {
          _paymentMethod = payMethods.first['id']?.toString() ?? 'cod';
        }
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<void> _applyCoupon(double subtotal) async {
    final code = _couponCtrl.text.trim().toUpperCase();
    if (code.isEmpty) return;
    setState(() => _applyingCoupon = true);
    try {
      final shopId = parseInt(_options?['shop']?['id']);
      final res = await _service.applyCoupon(
        code: code,
        shopId: shopId > 0 ? shopId : null,
        subtotal: subtotal,
      );
      if (!mounted) return;
      final disc = parseDouble(res['data']?['discountAmount']);
      setState(() {
        _appliedCouponCode = code;
        _couponDiscount = disc;
      });
      showAppSnackBar(context, res['message']?.toString() ?? 'Coupon applied!');
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _applyingCoupon = false);
    }
  }

  Future<void> _placeOrder() async {
    final portal = context.read<CustomerPortalProvider>();
    final items = (portal.cart?['items'] as List?) ?? [];
    if (items.isEmpty) {
      showAppSnackBar(context, 'Your cart is empty.', isError: true);
      return;
    }

    if (_deliveryType == 'delivery' && _selectedAddressId == null && (portal.customer?['address']?.toString().trim().isEmpty ?? true)) {
      showAppSnackBar(context, 'Please add or select a delivery address.', isError: true);
      return;
    }

    final payMethods = ((_options?['paymentMethods'] as List?) ?? []).cast<Map>();
    final chosenMethod = payMethods.firstWhere(
      (m) => m['id'] == _paymentMethod,
      orElse: () => {'id': _paymentMethod, 'instantPay': false},
    );
    final isInstant = chosenMethod['instantPay'] == true;

    setState(() => _submitting = true);
    try {
      final order = await portal.placeOrder(
        clientRequestId: _clientRequestId,
        note: _noteCtrl.text.trim().isNotEmpty ? _noteCtrl.text.trim() : null,
        deliveryType: _deliveryType,
        addressId: _deliveryType == 'delivery' ? _selectedAddressId : null,
        paymentMethod: _paymentMethod,
        couponCode: _appliedCouponCode,
        paymentReference: _payRefCtrl.text.trim().isNotEmpty ? _payRefCtrl.text.trim() : null,
        markPaid: isInstant,
      );
      if (!mounted) return;

      final subtotal = parseDouble(portal.cart?['subtotal'] ?? order['subtotal']);
      final baseFee = parseDouble(_options?['deliveryCharge']);
      final freeAbove = parseDouble(_options?['freeDeliveryAbove']);
      final deliveryFee = _deliveryType == 'pickup'
          ? 0.0
          : (freeAbove > 0 && subtotal >= freeAbove ? 0.0 : baseFee);

      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => PortalOrderConfirmationScreen(
            order: order,
            deliveryCharge: deliveryFee,
            couponDiscount: _couponDiscount,
            couponCode: _appliedCouponCode,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final cart = portal.cart;
    final items = (cart?['items'] as List?) ?? [];
    final subtotal = parseDouble(cart?['subtotal'] ?? cart?['estimatedTotal']);
    final taxTotal = parseDouble(cart?['taxTotal'] ?? cart?['tax_total']);

    final baseDelivery = parseDouble(_options?['deliveryCharge']);
    final freeAbove = parseDouble(_options?['freeDeliveryAbove']);
    final deliveryCharge = _deliveryType == 'pickup'
        ? 0.0
        : (freeAbove > 0 && subtotal >= freeAbove ? 0.0 : baseDelivery);
    final grandTotal = (subtotal + taxTotal - _couponDiscount + deliveryCharge).clamp(0.0, double.infinity);

    final cust = (_options?['customer'] as Map?) ?? portal.customer ?? {};
    final delivMethods = ((_options?['deliveryMethods'] as List?) ?? []).cast<Map>();
    final payMethods = ((_options?['paymentMethods'] as List?) ?? []).cast<Map>();
    final allowOrders = _options?['allowOrders'] != false;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: _submitting ? null : () => Navigator.pop(context),
        ),
        title: const Text('Checkout', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
      ),
      body: _loading
          ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 5))
          : _error != null
              ? Center(
                  child: EmptyState(
                    icon: Icons.error_outline_rounded,
                    title: 'Unable to Load Checkout',
                    subtitle: _error!,
                    buttonLabel: 'Retry',
                    onButtonPressed: _loadOptions,
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 110),
                  children: [
                    if (!allowOrders)
                      Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: AppColors.dangerBg, borderRadius: BorderRadius.circular(12)),
                        child: const Text(
                          'This shop is temporarily not accepting online orders.',
                          style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      ),

                    // ── 1. Customer Details ──
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('CUSTOMER DETAILS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                          const SizedBox(height: 8),
                          Text('${cust['name'] ?? 'Customer'} · ${cust['phone'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                          if ((cust['email']?.toString() ?? '').isNotEmpty)
                            Text(cust['email'].toString(), style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
                        ],
                      ),
                    ),

                    const SizedBox(height: 12),

                    // ── 2. Fulfilment Method ──
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('FULFILMENT METHOD', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                          const SizedBox(height: 8),
                          ...delivMethods.map((m) {
                            final id = m['id'].toString();
                            final sel = _deliveryType == id;
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              dense: true,
                              leading: Icon(sel ? Icons.radio_button_checked : Icons.radio_button_off, color: sel ? AppColors.brand600 : AppColors.textSecondary),
                              title: Text(m['label']?.toString() ?? id, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                              subtitle: Text(m['hint']?.toString() ?? '', style: const TextStyle(fontSize: 12)),
                              onTap: () => setState(() => _deliveryType = id),
                            );
                          }),
                        ],
                      ),
                    ),

                    // ── 3. Delivery Address (if delivery) ──
                    if (_deliveryType == 'delivery') ...[
                      const SizedBox(height: 12),
                      AppCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text('DELIVERY ADDRESS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                                TextButton.icon(
                                  onPressed: () async {
                                    final picked = await Navigator.push<Map<String, dynamic>>(
                                      context,
                                      MaterialPageRoute(builder: (_) => const PortalAddressesScreen(selectMode: true)),
                                    );
                                    await _loadOptions();
                                    if (picked != null && mounted) {
                                      setState(() => _selectedAddressId = parseInt(picked['id']));
                                    }
                                  },
                                  icon: const Icon(Icons.add_location_alt_outlined, size: 16),
                                  label: const Text('Add / Manage', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                ),
                              ],
                            ),
                            if (_addresses.isEmpty)
                              Text(
                                (cust['address']?.toString() ?? '').isNotEmpty
                                    ? 'Using profile address: ${cust['address']}'
                                    : 'No saved address found. Tap "Add / Manage" to add a delivery address.',
                                style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                              )
                            else
                              ..._addresses.map((a) {
                                final id = parseInt(a['id']);
                                final sel = _selectedAddressId == id;
                                final fullLine = [
                                  a['house_building'],
                                  a['street_area'],
                                  if ((a['landmark']?.toString() ?? '').isNotEmpty) 'Near ${a['landmark']}',
                                  '${a['city']}, ${a['state']} - ${a['pincode']}',
                                ].where((e) => e != null && e.toString().isNotEmpty).join(', ');

                                return InkWell(
                                  onTap: () => setState(() => _selectedAddressId = id),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(vertical: 6),
                                    child: Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Icon(sel ? Icons.radio_button_checked : Icons.radio_button_off, size: 20, color: sel ? AppColors.brand600 : AppColors.textSecondary),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text('${a['label'] ?? 'Home'} · ${a['contact_name'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                                              Text(fullLine, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                          ],
                        ),
                      ),
                    ],

                    const SizedBox(height: 12),

                    // ── 4. Payment Methods (Shop-enabled) ──
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('PAYMENT METHOD', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                          const SizedBox(height: 8),
                          ...payMethods.map((pm) {
                            final id = pm['id'].toString();
                            final sel = _paymentMethod == id;
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              dense: true,
                              leading: Icon(sel ? Icons.radio_button_checked : Icons.radio_button_off, color: sel ? AppColors.brand600 : AppColors.textSecondary),
                              title: Text(pm['label']?.toString() ?? id, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                              subtitle: Text(pm['hint']?.toString() ?? '', style: const TextStyle(fontSize: 12)),
                              onTap: () => setState(() => _paymentMethod = id),
                            );
                          }),
                          if (['upi', 'online', 'card', 'bank_transfer'].contains(_paymentMethod)) ...[
                            const SizedBox(height: 8),
                            TextField(
                              controller: _payRefCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Transaction / UTR Reference (Optional)',
                                hintText: 'Enter UPI Ref or Card Auth ID',
                                isDense: true,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),

                    const SizedBox(height: 12),

                    // ── 5. Coupon & Order Note ──
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('PROMO COUPON & NOTE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _couponCtrl,
                                  textCapitalization: TextCapitalization.characters,
                                  decoration: const InputDecoration(hintText: 'Enter coupon code', isDense: true),
                                ),
                              ),
                              const SizedBox(width: 8),
                              FilledButton(
                                onPressed: _applyingCoupon ? null : () => _applyCoupon(subtotal),
                                child: Text(_applyingCoupon ? '...' : 'Apply'),
                              ),
                            ],
                          ),
                          if (_appliedCouponCode != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Row(
                                children: [
                                  Pill('$_appliedCouponCode (-₹${_couponDiscount.toStringAsFixed(0)})', tone: Tone.success),
                                  TextButton(
                                    onPressed: () => setState(() {
                                      _appliedCouponCode = null;
                                      _couponDiscount = 0;
                                      _couponCtrl.clear();
                                    }),
                                    child: const Text('Remove', style: TextStyle(fontSize: 12, color: AppColors.danger)),
                                  ),
                                ],
                              ),
                            ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _noteCtrl,
                            decoration: const InputDecoration(labelText: 'Order Note (Optional)', hintText: 'e.g. Call on arrival', isDense: true),
                            maxLines: 2,
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 12),

                    // ── 6. Final Summary ──
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('ORDER SUMMARY (${items.length} ITEMS)', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5)),
                          const SizedBox(height: 10),
                          _summaryRow('Subtotal', subtotal),
                          if (taxTotal > 0) _summaryRow('GST / Tax', taxTotal),
                          if (_couponDiscount > 0) _summaryRow('Coupon Discount', -_couponDiscount, color: AppColors.success),
                          _summaryRow('Delivery Charges', deliveryCharge, zeroText: 'FREE'),
                          const Divider(height: 20),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text('Grand Total', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.forest)),
                              AmountText(amount: grandTotal, fontSize: 19, fontWeight: FontWeight.w900, color: AppColors.brand700),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
      bottomNavigationBar: _loading || _error != null
          ? null
          : SafeArea(
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
                decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: AppColors.border))),
                child: PrimaryButton(
                  label: _submitting ? 'Confirming Order...' : 'Place Order · ₹${grandTotal.toStringAsFixed(0)}',
                  icon: Icons.check_circle_outline_rounded,
                  loading: _submitting,
                  onPressed: (!allowOrders || _submitting || items.isEmpty) ? null : _placeOrder,
                ),
              ),
            ),
    );
  }

  Widget _summaryRow(String label, double amount, {Color? color, String? zeroText}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
          if (amount == 0 && zeroText != null)
            Text(zeroText, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.success))
          else
            AmountText(amount: amount, fontSize: 13.5, fontWeight: FontWeight.w700, color: color ?? AppColors.textPrimary),
        ],
      ),
    );
  }
}

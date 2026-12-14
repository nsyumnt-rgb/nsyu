import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import 'portal_checkout_screen.dart';

class PortalCartScreen extends StatefulWidget {
  const PortalCartScreen({super.key});

  @override
  State<PortalCartScreen> createState() => _PortalCartScreenState();
}

class _PortalCartScreenState extends State<PortalCartScreen> {
  final TextEditingController _addressCtrl = TextEditingController();
  final TextEditingController _couponCtrl = TextEditingController();
  bool _applyingCoupon = false;
  String? _appliedCouponCode;
  double _couponDiscount = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final portal = context.read<CustomerPortalProvider>();
      portal.refreshCart();
      final cust = portal.customer;
      if (cust?['address'] != null) {
        _addressCtrl.text = cust!['address'].toString();
      }
    });
  }

  @override
  void dispose() {
    _addressCtrl.dispose();
    _couponCtrl.dispose();
    super.dispose();
  }

  Future<void> _applyCoupon(double subtotal) async {
    final code = _couponCtrl.text.trim().toUpperCase();
    if (code.isEmpty) return;
    setState(() => _applyingCoupon = true);
    try {
      final portal = context.read<CustomerPortalProvider>();
      final shopId = parseInt(portal.customer?['shop']?['id']);
      final res = await CustomerPortalService().applyCoupon(
        code: code,
        shopId: shopId > 0 ? shopId : null,
        subtotal: subtotal,
      );
      if (!mounted) return;
      setState(() {
        _appliedCouponCode = code;
        _couponDiscount = parseDouble(res['data']?['discountAmount']);
      });
      showAppSnackBar(context, res['message']?.toString() ?? 'Coupon applied!');
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _applyingCoupon = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final cart = portal.cart;
    final items = (cart?['items'] as List<dynamic>?) ?? [];
    final subtotal = parseDouble(cart?['subtotal'] ?? cart?['estimatedTotal']);
    final taxTotal = parseDouble(cart?['taxTotal'] ?? cart?['tax_total']);
    final grandTotal = parseDouble(cart?['grandTotal'] ?? cart?['estimatedTotal'] ?? (subtotal + taxTotal));
    final cust = portal.customer;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF04261D), Color(0xFF064E3B), Color(0xFF047857)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
          ),
        ),
        elevation: 0,
        leading: Navigator.canPop(context)
            ? IconButton(
                icon: const Icon(Icons.arrow_back, color: Colors.white),
                onPressed: () => Navigator.pop(context),
              )
            : null,
        title: Text(
          items.isNotEmpty ? 'My Cart (${items.length} items)' : 'My Cart',
          style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold),
        ),
        actions: [
          if (items.isNotEmpty)
            TextButton.icon(
              onPressed: () async {
                final confirm = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Clear Cart?'),
                    content: const Text('Are you sure you want to remove all items from your cart?'),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                      FilledButton(
                        style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Clear'),
                      ),
                    ],
                  ),
                );
                if (confirm == true) {
                  portal.clearCart();
                }
              },
              icon: const Icon(Icons.delete_outline, color: Colors.white, size: 18),
              label: const Text(
                'Clear',
                style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
              ),
            ),
        ],
      ),

      body: items.isEmpty
          ? Center(
              child: EmptyState(
                icon: Icons.shopping_cart_outlined,
                title: 'Your Cart is Empty',
                subtitle: 'Browse the catalog to add products to your cart.',
                buttonLabel: 'Explore Catalog',
                onButtonPressed: () {
                  portal.switchTab(1);
                  if (Navigator.canPop(context)) {
                    Navigator.pop(context);
                  }
                },
              ),
            )
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Customer Delivery Card
                  AppCard(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: AppColors.blue50,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(Icons.person_pin_rounded, color: AppColors.navy900, size: 20),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    (cust?['name'] ?? 'Customer').toString(),
                                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.navy900),
                                  ),
                                  Text(
                                    'Mobile: +91 ${cust?['phone'] ?? ''}',
                                    style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _addressCtrl,
                          decoration: InputDecoration(
                            labelText: 'Delivery / Shop Address',
                            labelStyle: const TextStyle(fontSize: 12),
                            prefixIcon: const Icon(Icons.location_on_outlined, size: 18, color: AppColors.textSecondary),
                            filled: true,
                            fillColor: AppColors.bg,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppColors.border)),
                            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: AppColors.border)),
                            isDense: true,
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 16),

                  // Cart Items List
                  const SectionHeader(title: 'Selected Products'),
                  const SizedBox(height: 8),

                  ListView.separated(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (ctx, i) {
                      final item = items[i] as Map<String, dynamic>;
                      final prodId = parseInt(item['productId'] ?? item['product_id']);
                      final name = item['name']?.toString() ?? 'Product';
                      final qty = parseInt(item['quantity'], 1);
                      final unitPrice = parseDouble(item['unitPrice'] ?? item['price']);
                      final lineTotal = parseDouble(item['lineTotal'] ?? (qty * unitPrice));
                      final img = item['imageUrl']?.toString();
                      final exceedsStock = item['exceedsStock'] == true;
                      final availableStock = parseInt(item['availableStock']);

                      return AppCard(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Product Image
                                Container(
                                  width: 58,
                                  height: 58,
                                  decoration: BoxDecoration(
                                    color: AppColors.bg,
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: AppColors.border),
                                  ),
                                  child: img != null && img.isNotEmpty
                                      ? ClipRRect(
                                          borderRadius: BorderRadius.circular(10),
                                          child: Image.network(img, fit: BoxFit.contain),
                                        )
                                      : const Icon(Icons.image_outlined, color: AppColors.textSecondary),
                                ),
                                const SizedBox(width: 12),

                                // Name & Unit Price
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        name,
                                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold, color: AppColors.navy900),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      const SizedBox(height: 3),
                                      Row(
                                        children: [
                                          const Text('Unit: ', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                                          AmountText(amount: unitPrice, fontSize: 11.5, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                                        ],
                                      ),
                                      if (exceedsStock)
                                        Text(
                                          'Only $availableStock left in stock!',
                                          style: const TextStyle(fontSize: 10.5, color: AppColors.danger, fontWeight: FontWeight.bold),
                                        ),
                                    ],
                                  ),
                                ),

                                // Remove button
                                IconButton(
                                  icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.danger),
                                  onPressed: () => portal.setCartItem(prodId, 0),
                                  tooltip: 'Remove',
                                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                                  padding: EdgeInsets.zero,
                                ),
                              ],
                            ),

                            const Divider(height: 16, color: AppColors.border),

                            // Quantity Stepper and Item Total Row
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                // Stepper
                                Container(
                                  decoration: BoxDecoration(
                                    color: AppColors.bg,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: AppColors.border),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      IconButton(
                                        icon: const Icon(Icons.remove, size: 16, color: AppColors.navy900),
                                        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                                        padding: EdgeInsets.zero,
                                        onPressed: () {
                                          portal.setCartItem(prodId, qty - 1);
                                        },
                                      ),
                                      Container(
                                        constraints: const BoxConstraints(minWidth: 28),
                                        alignment: Alignment.center,
                                        child: Text(
                                          '$qty',
                                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: AppColors.navy900),
                                        ),
                                      ),
                                      IconButton(
                                        icon: const Icon(Icons.add, size: 16, color: AppColors.navy900),
                                        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                                        padding: EdgeInsets.zero,
                                        onPressed: () {
                                          portal.setCartItem(prodId, qty + 1);
                                        },
                                      ),
                                    ],
                                  ),
                                ),

                                // Item Total
                                AmountText(
                                  amount: lineTotal,
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: AppColors.navy900,
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),

                  const SizedBox(height: 18),

                  // Coupon Code Card
                  AppCard(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Apply Promo Coupon', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.navy900)),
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
                            padding: const EdgeInsets.only(top: 8),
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
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),

                  // Order Summary Card
                  AppCard(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Price Details',
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.navy900),
                        ),
                        const SizedBox(height: 12),
                        _buildSummaryRow('Items Subtotal', subtotal),
                        if (taxTotal > 0)
                          _buildSummaryRow('Estimated Tax / GST', taxTotal),
                        if (_couponDiscount > 0)
                          _buildSummaryRow('Coupon Discount', -_couponDiscount, color: AppColors.success),
                        const Divider(height: 16, color: AppColors.border),
                        _buildSummaryRow(
                          'Estimated Total',
                          (grandTotal - _couponDiscount).clamp(0.0, double.infinity),
                          isBold: true,
                          fontSize: 16,
                          color: AppColors.navy900,
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 20),

                  // Proceed to Checkout CTA
                  PrimaryButton(
                    label: 'Proceed to Checkout',
                    icon: Icons.shopping_bag_outlined,
                    onPressed: items.isEmpty
                        ? null
                        : () {
                            for (final it in items) {
                              if (it['exceedsStock'] == true || it['isUnavailable'] == true) {
                                showAppSnackBar(
                                  context,
                                  '${it['name']} exceeds available stock. Please adjust quantity.',
                                  isError: true,
                                );
                                return;
                              }
                            }
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => PortalCheckoutScreen(
                                  initialCouponCode: _appliedCouponCode,
                                  initialCouponDiscount: _couponDiscount,
                                ),
                              ),
                            );
                          },
                  ),
                  const SizedBox(height: 28),
                ],
              ),
            ),
    );
  }

  Widget _buildSummaryRow(String label, double amount, {bool isBold = false, Color? color, double fontSize = 13}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: fontSize,
              fontWeight: isBold ? FontWeight.bold : FontWeight.w500,
              color: isBold ? AppColors.navy900 : AppColors.textSecondary,
            ),
          ),
          AmountText(
            amount: amount,
            fontSize: fontSize,
            fontWeight: isBold ? FontWeight.w800 : FontWeight.w600,
            color: color ?? AppColors.navy900,
          ),
        ],
      ),
    );
  }
}

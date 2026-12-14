import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/saved_order.dart';
import '../../providers/customer_portal_provider.dart';
import '../../theme/app_theme.dart';
import 'portal_order_detail_screen.dart';

/// Screen 9: Order Confirmation displayed after transactional order creation.
class PortalOrderConfirmationScreen extends StatelessWidget {
  final Map<String, dynamic> order;
  final double deliveryCharge;
  final double couponDiscount;
  final String? couponCode;

  const PortalOrderConfirmationScreen({
    super.key,
    required this.order,
    this.deliveryCharge = 0,
    this.couponDiscount = 0,
    this.couponCode,
  });

  @override
  Widget build(BuildContext context) {
    final portal = context.read<CustomerPortalProvider>();
    final orderId = parseInt(order['id']);
    final orderNum = formatOrderNumber(order['order_number']?.toString() ?? orderId);
    final total = parseDouble(order['total_amount']);
    final paymentStatus = (order['payment_status'] ?? 'Unpaid').toString();
    final deliveryType = (order['order_type'] ?? 'Delivery').toString();
    final address = (order['shipping_address'] ?? '').toString();
    final dt = order['order_date']?.toString() ?? order['createdAt']?.toString();
    final dateStr = formatDateSafe(dt, 'dd MMM yyyy, hh:mm a');

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              const SizedBox(height: 20),
              Container(
                width: 80,
                height: 80,
                decoration: const BoxDecoration(
                  color: AppColors.successBg,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.check_circle_rounded, color: AppColors.success, size: 52),
              ),
              const SizedBox(height: 18),
              const Text(
                'Order Confirmed!',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: AppColors.forest),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 6),
              const Text(
                'Thank you for ordering with NSYU. The shop has been notified.',
                style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 22),
              AppCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  children: [
                    _row('Order Number', orderNum, bold: true),
                    const Divider(height: 20),
                    _row('Order Date', dateStr),
                    const SizedBox(height: 10),
                    _row('Fulfilment Method', deliveryType),
                    if (address.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      _row('Delivery Address', address),
                    ],
                    if (couponCode != null && couponDiscount > 0) ...[
                      const SizedBox(height: 10),
                      _row('Coupon ($couponCode)', '-₹${couponDiscount.toStringAsFixed(2)}'),
                    ],
                    if (deliveryCharge > 0) ...[
                      const SizedBox(height: 10),
                      _row('Delivery Charges', '₹${deliveryCharge.toStringAsFixed(2)}'),
                    ],
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Payment Status', style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                        StatusChip(
                          label: paymentStatus.toUpperCase(),
                          variant: paymentStatus.toLowerCase() == 'paid'
                              ? StatusChipVariant.success
                              : StatusChipVariant.warning,
                        ),
                      ],
                    ),
                    const Divider(height: 22),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Total Payable',
                          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.navy900),
                        ),
                        AmountText(amount: total, fontSize: 20, fontWeight: FontWeight.w900, color: AppColors.brand700),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              PrimaryButton(
                label: 'View Order Details & Track',
                icon: Icons.local_shipping_outlined,
                onPressed: () {
                  Navigator.popUntil(context, (route) => route.isFirst);
                  if (orderId > 0) {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => PortalOrderDetailScreen(orderId: orderId)),
                    );
                  } else {
                    portal.switchTab(2);
                  }
                },
              ),
              const SizedBox(height: 12),
              SecondaryButton(
                label: 'Continue Shopping',
                icon: Icons.storefront_outlined,
                onPressed: () {
                  portal.switchTab(0);
                  Navigator.popUntil(context, (route) => route.isFirst);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _row(String label, String val, {bool bold = false}) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            val,
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
              color: AppColors.textPrimary,
            ),
          ),
        ),
      ],
    );
  }
}

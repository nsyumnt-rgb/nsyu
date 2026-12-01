import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../navigation/app_navigation.dart';
import '../../../theme/app_theme.dart';
import '../whatsapp_share.dart';

class LedgerDatePill extends StatelessWidget {
  final String date;

  const LedgerDatePill({super.key, required this.date});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        decoration: BoxDecoration(
          color: AppColors.border.withValues(alpha: 0.6),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(
          date,
          style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w600,
            color: AppColors.textSecondary,
          ),
        ),
      ),
    );
  }
}

class LedgerBillCard extends StatelessWidget {
  final String billNo;
  final String time;
  final double amount;
  final double? runningBalance;
  final bool hasPdf;
  final bool isRedBadge;
  final NumberFormat moneyFormatter;

  const LedgerBillCard({
    super.key,
    required this.billNo,
    required this.time,
    required this.amount,
    this.runningBalance,
    required this.moneyFormatter,
    this.hasPdf = false,
    this.isRedBadge = false,
  });

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: AppColors.blue50,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  Icons.receipt_outlined,
                  color: AppColors.navy900,
                  size: 20,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Bill - $billNo',
                      style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.navy900,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      time,
                      style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  AmountText(
                    amount: amount,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.navy900,
                  ),
                  if (runningBalance != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      'Bal: ₹${moneyFormatter.format(runningBalance)}',
                      style: const TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
                    ),
                  ],
                ],
              ),
            ],
          ),
          if (hasPdf) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.bg,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: [
                  Container(
                    width: 44,
                    height: 32,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(4),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: const Center(
                      child: Text(
                        'NSYU',
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w800,
                          color: AppColors.navy900,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Invoice.pdf',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        Text(
                          'Tap to view / print',
                          style: TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  InkWell(
                    onTap: () {
                      AppNavigation.openBillDetails(context, invoiceNo: billNo);
                    },
                    borderRadius: BorderRadius.circular(20),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.blue50,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: AppColors.blue600, width: 1.0),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.visibility_outlined, size: 14, color: AppColors.blue600),
                          SizedBox(width: 4),
                          Text(
                            'View Bill',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: AppColors.blue600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class LedgerPaymentCard extends StatelessWidget {
  final String title;
  final String subtitle;
  final double amount;
  final double? runningBalance;
  final NumberFormat moneyFormatter;

  /// "Give" entry: shown in red with an up arrow.
  final bool isGive;
  final String? notes;
  final String? photoUrl;

  /// Called after the user confirms removing the photo (a wrong photo was added).
  final Future<void> Function()? onRemovePhoto;

  /// Opens the entry to edit or delete it.
  final VoidCallback? onTap;

  /// Sends a receipt for this payment on WhatsApp.
  final VoidCallback? onWhatsApp;

  const LedgerPaymentCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.amount,
    this.runningBalance,
    required this.moneyFormatter,
    this.isGive = false,
    this.notes,
    this.photoUrl,
    this.onRemovePhoto,
    this.onTap,
    this.onWhatsApp,
  });

  void _openPhoto(BuildContext context) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        insetPadding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              children: [
                InteractiveViewer(child: Image.network(photoUrl!, fit: BoxFit.contain)),
                Positioned(
                  top: 4,
                  right: 4,
                  child: IconButton.filledTonal(
                    tooltip: 'Close',
                    onPressed: () => Navigator.pop(ctx),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ),
              ],
            ),
            if (onRemovePhoto != null)
              Padding(
                padding: const EdgeInsets.all(8),
                child: TextButton.icon(
                  onPressed: () async {
                    final ok = await showDialog<bool>(
                      context: ctx,
                      builder: (c) => AlertDialog(
                        title: const Text('Remove photo?'),
                        content: const Text('The entry stays; only this photo is removed.'),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
                          FilledButton(
                            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
                            onPressed: () => Navigator.pop(c, true),
                            child: const Text('Remove'),
                          ),
                        ],
                      ),
                    );
                    if (ok == true) {
                      if (ctx.mounted) Navigator.pop(ctx);
                      await onRemovePhoto!();
                    }
                  },
                  icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  label: const Text('Remove photo', style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w700)),
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.all(12),
      onTap: onTap,
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: isGive ? const Color(0xFFFEE2E2) : const Color(0xFFDCFCE7),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              isGive ? Icons.arrow_upward_rounded : Icons.arrow_downward_rounded,
              color: isGive ? AppColors.danger : AppColors.success,
              size: 20,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                ),
                if (notes != null && notes!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    notes!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, color: AppColors.textPrimary),
                  ),
                ],
              ],
            ),
          ),
          if (photoUrl != null && photoUrl!.isNotEmpty) ...[
            InkWell(
              onTap: () => _openPhoto(context),
              borderRadius: BorderRadius.circular(8),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(border: Border.all(color: AppColors.border), color: Colors.white),
                  child: Image.network(
                    photoUrl!,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, size: 18, color: AppColors.textSecondary),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
          ],
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              AmountText(
                amount: amount,
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: isGive ? AppColors.danger : AppColors.success,
              ),
              if (runningBalance != null) ...[
                const SizedBox(height: 2),
                Text(
                  'Bal: ₹${moneyFormatter.format(runningBalance)}',
                  style: const TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
                ),
              ],
              if (onWhatsApp != null) ...[
                const SizedBox(height: 6),
                WhatsAppShareButton(tooltip: 'Send receipt on WhatsApp', onTap: onWhatsApp!),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

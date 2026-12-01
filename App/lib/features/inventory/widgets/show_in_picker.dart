import 'package:flutter/material.dart';

import '../../../theme/app_theme.dart';

/// Where a product is offered — same four choices as the website's
/// "Show in" menu (products.visibility).
class ShowInOption {
  final String value;
  final String badge;
  final String label;
  final String hint;
  final Color fg;
  final Color bg;

  const ShowInOption(this.value, this.badge, this.label, this.hint, this.fg, this.bg);
}

const showInOptions = <ShowInOption>[
  ShowInOption('both', 'BOTH', 'Marketplace + POS', 'Customers can order it online and it can be billed at the counter',
      Color(0xFF047857), Color(0xFFECFDF5)),
  ShowInOption('marketplace', 'MKT', 'Marketplace only', 'Shown to customers online, not offered in POS billing',
      Color(0xFF0369A1), Color(0xFFF0F9FF)),
  ShowInOption('pos', 'POS', 'POS billing only', 'Billed at the counter, hidden from the marketplace',
      Color(0xFF6D28D9), Color(0xFFF5F3FF)),
  ShowInOption('hidden', 'HIDE', 'Hidden', 'Not in the marketplace or POS billing; still in Inventory',
      Color(0xFF475569), Color(0xFFF1F5F9)),
];

ShowInOption showInOptionFor(String value) =>
    showInOptions.firstWhere((o) => o.value == value, orElse: () => showInOptions.first);

/// Small coloured badge (BOTH / MKT / POS / HIDE) with a dropdown arrow.
class ShowInBadge extends StatelessWidget {
  final String value;
  final bool saving;
  final VoidCallback? onTap;

  const ShowInBadge({super.key, required this.value, this.saving = false, this.onTap});

  @override
  Widget build(BuildContext context) {
    final o = showInOptionFor(value);
    return Material(
      color: o.bg,
      borderRadius: BorderRadius.circular(6),
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: saving ? null : onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(6, 3, 3, 3),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(6),
            border: Border.all(color: o.fg.withValues(alpha: 0.25)),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (saving)
              SizedBox(width: 10, height: 10, child: CircularProgressIndicator(strokeWidth: 1.6, color: o.fg))
            else
              Text(o.badge, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.6, color: o.fg)),
            Icon(Icons.arrow_drop_down_rounded, size: 15, color: o.fg),
          ]),
        ),
      ),
    );
  }
}

/// Bottom sheet "Show in" picker. Returns the chosen value, or null.
Future<String?> pickShowIn(BuildContext context, {required String productName, required String current}) {
  return showModalBottomSheet<String>(
    context: context,
    showDragHandle: true,
    backgroundColor: AppColors.surface,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Show in', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
            const SizedBox(height: 2),
            Text(productName,
                maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
            const SizedBox(height: 10),
            for (final o in showInOptions)
              InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => Navigator.pop(ctx, o.value),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: o.value == current ? const Color(0xFFF8FAFC) : null,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: o.value == current ? AppColors.success : AppColors.border),
                  ),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(
                      width: 44,
                      alignment: Alignment.center,
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      decoration: BoxDecoration(color: o.bg, borderRadius: BorderRadius.circular(6)),
                      child: Text(o.badge,
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, letterSpacing: 0.6, color: o.fg)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(o.label,
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
                        const SizedBox(height: 2),
                        Text(o.hint, style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary, height: 1.3)),
                      ]),
                    ),
                    if (o.value == current) const Icon(Icons.check_circle_rounded, size: 20, color: AppColors.success),
                  ]),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}

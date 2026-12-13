import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../models/product.dart';
import '../theme/app_theme.dart';

/// Standard product card used in every product grid (Products, POS, Inventory):
/// white photo on top, 2-line name, 1-line spec, price with a stock badge,
/// then one action button.
class ProductGridCard extends StatelessWidget {
  final String name;

  /// One muted line: size / spec, code, category.
  final String spec;
  final String? imageUrl;
  final double price;
  final int stock;
  final VoidCallback? onTap;

  /// Main button, e.g. "+ Add" (POS / Products) or "Restock" (Inventory).
  final String actionLabel;
  final IconData actionIcon;
  final VoidCallback? onAction;

  /// Shown instead of the button when set, e.g. "In cart".
  final String? doneLabel;

  /// Optional second, smaller button (e.g. "Edit" in Inventory).
  final IconData? secondaryIcon;
  final String? secondaryTooltip;
  final VoidCallback? onSecondary;

  /// Optional favourite heart over the photo.
  final bool? isFav;
  final VoidCallback? onToggleFav;

  /// Optional small widget over the photo's top-left corner (e.g. "Show in").
  final Widget? topLeft;

  /// Optional badge pills for Shop Products: Box, Rack, Company, and custom stock label (e.g. customer portal "In stock").
  final String? boxNumber;
  final String? rackNumber;
  final String? company;
  final String? stockLabel;
  final bool? stockOkOverride;

  /// When above 0 the button becomes a "[-] qty [+]" stepper.
  final int cartQty;
  final VoidCallback? onIncrement;
  final VoidCallback? onDecrement;

  /// Tapping the number, to type a quantity.
  final VoidCallback? onQtyTap;

  const ProductGridCard({
    super.key,
    required this.name,
    required this.spec,
    required this.imageUrl,
    required this.price,
    required this.stock,
    this.onTap,
    this.actionLabel = 'Add',
    this.actionIcon = Icons.add_rounded,
    this.onAction,
    this.doneLabel,
    this.secondaryIcon,
    this.secondaryTooltip,
    this.onSecondary,
    this.isFav,
    this.onToggleFav,
    this.topLeft,
    this.boxNumber,
    this.rackNumber,
    this.company,
    this.stockLabel,
    this.stockOkOverride,
    this.cartQty = 0,
    this.onIncrement,
    this.onDecrement,
    this.onQtyTap,
  });

  /// Card for a [Product] at its selling price (or [priceOverride] such as live price).
  factory ProductGridCard.product(
    Product item, {
    Key? key,
    double? priceOverride,
    Widget? topLeft,
    VoidCallback? onTap,
    String actionLabel = 'Add',
    IconData actionIcon = Icons.add_rounded,
    VoidCallback? onAction,
    String? doneLabel,
    bool? isFav,
    VoidCallback? onToggleFav,
    int cartQty = 0,
    VoidCallback? onIncrement,
    VoidCallback? onDecrement,
    VoidCallback? onQtyTap,
  }) {
    final autoTopLeft = topLeft ??
        (item.boxRackLabel.isNotEmpty
            ? Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2.5),
                decoration: BoxDecoration(
                  color: const Color(0xFFF0FDF4).withValues(alpha: 0.94),
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: const Color(0xFFBBF7D0)),
                ),
                child: Text(
                  item.boxRackLabel,
                  style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: Color(0xFF065F46)),
                ),
              )
            : null);
    return ProductGridCard(
      key: key,
      name: item.desc,
      spec: specLine([
        item.code,
        if (item.models.isNotEmpty) item.models.take(2).join(', '),
        if (item.spec.trim().isNotEmpty) item.spec,
        item.category,
      ]),
      imageUrl: item.imageUrl,
      price: priceOverride ?? item.slPrice,
      stock: item.stock,
      boxNumber: item.boxNumber,
      rackNumber: item.rackNumber,
      company: item.companies.isNotEmpty ? item.companies.take(2).join(', ') : null,
      topLeft: autoTopLeft,
      onTap: onTap,
      actionLabel: actionLabel,
      actionIcon: actionIcon,
      onAction: onAction,
      doneLabel: doneLabel,
      isFav: isFav,
      onToggleFav: onToggleFav,
      cartQty: cartQty,
      onIncrement: onIncrement,
      onDecrement: onDecrement,
      onQtyTap: onQtyTap,
    );
  }

  /// Joins the non-empty parts with " · ".
  static String specLine(List<String?> parts) =>
      parts.map((p) => (p ?? '').trim()).where((p) => p.isNotEmpty).join(' · ');

  static final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);

  /// Width at which a grid gets one more column (2 on phones, 4–5 on tablets).
  static int columnsFor(double width) {
    if (width >= 1100) return 5;
    if (width >= 820) return 4;
    if (width >= 600) return 3;
    return 2;
  }

  /// Card height for the grid (photo is square, details below fit Stock, Box, Rack, Company + stepper).
  static double extentFor(double cardWidth) => cardWidth + 186;

  @override
  Widget build(BuildContext context) {
    final low = stockOkOverride != null ? !stockOkOverride! : stock <= 5;
    final stockText = stockLabel ?? (stock <= 0 ? 'Out' : (low ? 'Low $stock' : '$stock in stock'));
    final stockFg = low ? const Color(0xFFB91C1C) : const Color(0xFF15803D);
    final stockBg = low ? const Color(0xFFFEE2E2) : const Color(0xFFDCFCE7);
    final hasMetaChips = (boxNumber?.trim().isNotEmpty ?? false) ||
        (rackNumber?.trim().isNotEmpty ?? false) ||
        (company?.trim().isNotEmpty ?? false);

    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AspectRatio(
                aspectRatio: 1,
                child: Stack(
                  children: [
                    Positioned.fill(
                      child: Container(
                        color: Colors.white,
                        padding: const EdgeInsets.all(8),
                        child: imageUrl != null && imageUrl!.isNotEmpty
                            ? Image.network(
                                imageUrl!,
                                fit: BoxFit.contain,
                                errorBuilder: (_, __, ___) => _placeholder(),
                              )
                            : _placeholder(),
                      ),
                    ),
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 0,
                      child: Container(height: 1, color: AppColors.border),
                    ),
                    if (topLeft != null) Positioned(top: 6, left: 6, child: topLeft!),
                    if (isFav != null)
                      Positioned(
                        top: 2,
                        right: 2,
                        child: IconButton(
                          visualDensity: VisualDensity.compact,
                          iconSize: 18,
                          tooltip: isFav! ? 'Remove favourite' : 'Favourite',
                          onPressed: onToggleFav,
                          icon: Icon(
                            isFav! ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                            color: isFav! ? AppColors.danger : AppColors.slate400,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(8, 7, 8, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.forest, height: 1.25),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        spec,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                      ),
                      if (hasMetaChips) ...[
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 4,
                          runSpacing: 3,
                          children: [
                            if (company != null && company!.trim().isNotEmpty)
                              _miniPill(company!.trim(), const Color(0xFF0369A1), const Color(0xFFE0F2FE)),
                            if (boxNumber != null && boxNumber!.trim().isNotEmpty)
                              _miniPill('Box ${boxNumber!.trim()}', const Color(0xFF92400E), const Color(0xFFFEF3C7)),
                            if (rackNumber != null && rackNumber!.trim().isNotEmpty)
                              _miniPill('Rack ${rackNumber!.trim()}', const Color(0xFF3730A3), const Color(0xFFE0E7FF)),
                          ],
                        ),
                      ],
                      const Spacer(),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              _money.format(price),
                              maxLines: 1,
                              style: const TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                color: AppColors.forest,
                                fontFeatures: [FontFeature.tabularFigures()],
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(color: stockBg, borderRadius: BorderRadius.circular(6)),
                            child: Text(
                              stockText,
                              style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: stockFg),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      SizedBox(
                        height: 30,
                        child: Row(
                          children: [
                            Expanded(child: _actionButton()),
                            if (secondaryIcon != null) ...[
                              const SizedBox(width: 6),
                              SizedBox(
                                width: 34,
                                child: OutlinedButton(
                                  onPressed: onSecondary,
                                  style: OutlinedButton.styleFrom(
                                    padding: EdgeInsets.zero,
                                    side: const BorderSide(color: AppColors.border),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                  ),
                                  child: Tooltip(
                                    message: secondaryTooltip ?? '',
                                    child: Icon(secondaryIcon, size: 16, color: AppColors.textSecondary),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _actionButton() {
    if (cartQty > 0) {
      Widget step(IconData icon, String tip, VoidCallback? onTap) => Tooltip(
            message: tip,
            child: InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: 34,
                height: 30,
                child: Icon(icon, size: 17, color: onTap == null ? Colors.white54 : Colors.white),
              ),
            ),
          );
      return Container(
        decoration: BoxDecoration(color: AppColors.brand600, borderRadius: BorderRadius.circular(8)),
        child: Row(
          children: [
            step(Icons.remove_rounded, 'Less', onDecrement),
            Expanded(
              child: InkWell(
                onTap: onQtyTap,
                child: Center(
                  child: Text(
                    '$cartQty',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      fontFeatures: [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
              ),
            ),
            step(Icons.add_rounded, 'More', onIncrement),
          ],
        ),
      );
    }
    if (doneLabel != null) {
      return Container(
        alignment: Alignment.center,
        decoration: BoxDecoration(color: const Color(0xFFDCFCE7), borderRadius: BorderRadius.circular(8)),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.check_rounded, size: 14, color: Color(0xFF15803D)),
            const SizedBox(width: 4),
            Text(doneLabel!, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF15803D))),
          ],
        ),
      );
    }
    return FilledButton.icon(
      onPressed: onAction,
      icon: Icon(actionIcon, size: 15),
      label: Text(actionLabel, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    );
  }

  Widget _miniPill(String text, Color fg, Color bg) => Container(
        margin: const EdgeInsets.only(right: 4),
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(5)),
        child: Text(
          text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: fg),
        ),
      );

  Widget _placeholder() {
    final t = name.trim();
    final initials = t.isEmpty ? '?' : t.split(RegExp(r'\s+')).take(2).map((w) => w[0].toUpperCase()).join();
    return Center(
      child: Text(initials, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.slate400)),
    );
  }
}

/// Grid of [ProductGridCard]s: 2 columns on phones, more on wider screens.
SliverGridDelegate productGridDelegate(double width, {double padding = 32}) {
  final cols = ProductGridCard.columnsFor(width);
  const gap = 10.0;
  final cardW = (width - padding - gap * (cols - 1)) / cols;
  return SliverGridDelegateWithFixedCrossAxisCount(
    crossAxisCount: cols,
    crossAxisSpacing: gap,
    mainAxisSpacing: gap,
    mainAxisExtent: ProductGridCard.extentFor(cardW),
  );
}

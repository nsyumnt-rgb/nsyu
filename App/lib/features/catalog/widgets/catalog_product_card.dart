import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../models/product.dart';
import '../../../navigation/app_navigation.dart';
import '../../../providers/catalog_provider.dart';
import '../../../theme/app_theme.dart';

/// One product as a phone card, matching the website's product rows:
/// photo, category and stock pills, name, code, selling price, add-to-cart.
class CatalogProductCard extends StatelessWidget {
  final Product item;
  final int index;
  final int qty;
  final bool isFav;
  final bool isExpanded;
  final CatalogProvider provider;
  final ValueChanged<int> onQtyChanged;
  final VoidCallback onToggleFav;
  final VoidCallback onToggleExpand;
  final VoidCallback onAddToCart;

  const CatalogProductCard({
    super.key,
    required this.item,
    required this.index,
    required this.qty,
    required this.isFav,
    required this.isExpanded,
    required this.provider,
    required this.onQtyChanged,
    required this.onToggleFav,
    required this.onToggleExpand,
    required this.onAddToCart,
  });

  static final _money = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);

  @override
  Widget build(BuildContext context) {
    final isInCart = provider.isItemInCart(item.code);

    final Tone stockTone;
    final String stockText;
    if (item.stock > 5) {
      stockTone = Tone.success;
      stockText = 'In stock · ${item.stock}';
    } else if (item.stock > 0) {
      stockTone = Tone.warning;
      stockText = 'Low · ${item.stock}';
    } else {
      stockTone = Tone.danger;
      stockText = 'Out of stock';
    }

    final code = item.code.isNotEmpty ? item.code : (item.referenceCode ?? '');

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => AppNavigation.openProductDetails(context, product: item),
        borderRadius: BorderRadius.circular(AppRadius.card),
        child: Ink(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(AppRadius.card),
            border: Border.all(color: AppColors.border),
            boxShadow: AppShadows.soft,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: ListThumb(
                  imageUrl: item.imageUrl,
                  fallbackText: item.brand?.isNotEmpty == true ? item.brand! : item.desc,
                  size: 76,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Text(
                            item.desc,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: AppColors.forest,
                              height: 1.25,
                            ),
                          ),
                        ),
                        InkResponse(
                          onTap: onToggleFav,
                          radius: 20,
                          child: Padding(
                            padding: const EdgeInsets.only(left: 6),
                            child: Icon(
                              isFav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                              color: isFav ? AppColors.danger : AppColors.slate400,
                              size: 20,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (code.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        code,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary, fontWeight: FontWeight.w600),
                      ),
                    ],
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        if (item.category.isNotEmpty) Pill(item.category, tone: Tone.brand),
                        Pill(stockText, tone: stockTone),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            _money.format(item.slPrice),
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                              color: AppColors.forest,
                              letterSpacing: -0.3,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                        ),
                        if (isInCart)
                          const Pill('In cart', tone: Tone.success, icon: Icons.check_circle_rounded)
                        else
                          SizedBox(
                            height: 36,
                            child: FilledButton.icon(
                              onPressed: onAddToCart,
                              icon: const Icon(Icons.add_shopping_cart_rounded, size: 16),
                              label: const Text('Add', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800)),
                              style: FilledButton.styleFrom(
                                backgroundColor: AppColors.brand600,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 14),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm + 2)),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

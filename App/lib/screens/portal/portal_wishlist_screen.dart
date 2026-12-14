import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../providers/customer_portal_provider.dart';
import '../../theme/app_theme.dart';
import 'portal_cart_screen.dart';
import 'portal_product_detail_screen.dart';

/// Screen 12: Server-persisted Customer Wishlist.
class PortalWishlistScreen extends StatefulWidget {
  const PortalWishlistScreen({super.key});

  @override
  State<PortalWishlistScreen> createState() => _PortalWishlistScreenState();
}

class _PortalWishlistScreenState extends State<PortalWishlistScreen> {
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _refresh());
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    await context.read<CustomerPortalProvider>().refreshWishlist();
    if (mounted) setState(() => _loading = false);
  }

  String? _resolveUrl(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final clean = raw.trim();
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return clean.startsWith('/') ? '$origin$clean' : '$origin/$clean';
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final items = portal.wishlist;
    final cartCount = portal.cartItemCount;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        titleSpacing: 16,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Wishlist', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
            Text('${items.length} saved item${items.length == 1 ? '' : 's'}',
                style: const TextStyle(color: AppColors.brand100, fontSize: 11.5)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'My Cart',
            icon: Badge(
              isLabelVisible: cartCount > 0,
              label: Text('$cartCount'),
              backgroundColor: AppColors.warning,
              child: const Icon(Icons.shopping_cart_outlined, color: Colors.white),
            ),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalCartScreen())),
          ),
        ],
      ),
      body: _loading && items.isEmpty
          ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 4))
          : items.isEmpty
              ? Center(
                  child: EmptyState(
                    icon: Icons.favorite_border_rounded,
                    title: 'Your Wishlist is Empty',
                    subtitle: 'Tap the heart icon on any product to save it for later.',
                    buttonLabel: 'Explore Categories',
                    onButtonPressed: () => portal.switchTab(1),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _refresh,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(14),
                    itemCount: items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, idx) {
                      final item = items[idx];
                      final prodId = parseInt(item['productId'] ?? item['id']);
                      final name = item['name']?.toString() ?? 'Product';
                      final sku = item['sku']?.toString() ?? '';
                      final brand = item['brand']?.toString() ?? '';
                      final price = parseDouble(item['price']);
                      final avail = (item['availability'] ?? 'in_stock').toString();
                      final inStock = avail != 'out_of_stock';
                      final imgUrl = _resolveUrl(item['imageUrl']?.toString());

                      return AppCard(
                        padding: const EdgeInsets.all(12),
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => PortalProductDetailScreen(productId: prodId, initialProduct: item)),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 72,
                              height: 72,
                              decoration: BoxDecoration(
                                color: AppColors.bg,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: AppColors.border),
                              ),
                              padding: const EdgeInsets.all(4),
                              child: imgUrl != null
                                  ? Image.network(imgUrl, fit: BoxFit.contain, errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, color: AppColors.slate400))
                                  : const Icon(Icons.image_outlined, color: AppColors.slate400),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          name,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: AppColors.forest),
                                        ),
                                      ),
                                      IconButton(
                                        icon: const Icon(Icons.delete_outline_rounded, size: 19, color: AppColors.danger),
                                        tooltip: 'Remove',
                                        constraints: const BoxConstraints(),
                                        padding: EdgeInsets.zero,
                                        onPressed: () async {
                                          await portal.toggleWishlist(item);
                                          if (context.mounted) showAppSnackBar(context, 'Removed from Wishlist');
                                        },
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    [if (brand.isNotEmpty) brand, if (sku.isNotEmpty) 'SKU: $sku'].join(' · '),
                                    style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          AmountText(amount: price, fontSize: 15.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                                          const SizedBox(height: 2),
                                          StatusChip(
                                            label: !inStock ? 'OUT OF STOCK' : (avail == 'low_stock' ? 'LOW STOCK' : 'IN STOCK'),
                                            variant: !inStock ? StatusChipVariant.danger : (avail == 'low_stock' ? StatusChipVariant.warning : StatusChipVariant.success),
                                          ),
                                        ],
                                      ),
                                      FilledButton.icon(
                                        style: FilledButton.styleFrom(
                                          backgroundColor: AppColors.brand600,
                                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                          visualDensity: VisualDensity.compact,
                                        ),
                                        icon: const Icon(Icons.add_shopping_cart_rounded, size: 15),
                                        label: const Text('Move to Cart', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                        onPressed: !inStock
                                            ? null
                                            : () async {
                                                try {
                                                  await portal.setCartItem(prodId, 1);
                                                  await portal.toggleWishlist(item);
                                                  if (context.mounted) {
                                                    showAppSnackBar(context, '$name moved to cart');
                                                  }
                                                } catch (e) {
                                                  if (context.mounted) showAppSnackBar(context, '$e', isError: true);
                                                }
                                              },
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}

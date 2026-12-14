import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/product_grid_card.dart';
import 'portal_cart_screen.dart';
import 'portal_checkout_screen.dart';

class PortalProductDetailScreen extends StatefulWidget {
  final int productId;
  final Map<String, dynamic>? initialProduct;

  const PortalProductDetailScreen({
    super.key,
    required this.productId,
    this.initialProduct,
  });

  @override
  State<PortalProductDetailScreen> createState() => _PortalProductDetailScreenState();
}

class _PortalProductDetailScreenState extends State<PortalProductDetailScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  Map<String, dynamic>? _product;
  bool _loading = true;
  bool _busyCart = false;
  int _selectedQty = 1;
  int _activeImg = 0;

  @override
  void initState() {
    super.initState();
    _product = widget.initialProduct;
    _load();
  }

  Future<void> _load() async {
    try {
      final full = await _service.getProduct(widget.productId);
      if (!mounted) return;
      setState(() {
        _product = full;
        _loading = false;
      });
      context.read<CustomerPortalProvider>().recordRecentlyViewed(full);
    } catch (_) {
      if (mounted) {
        setState(() => _loading = false);
        if (_product != null) {
          context.read<CustomerPortalProvider>().recordRecentlyViewed(_product!);
        }
      }
    }
  }

  String? _resolveUrl(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final clean = raw.trim();
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return clean.startsWith('/') ? '$origin$clean' : '$origin/$clean';
  }

  List<String> _extractImages(Map<String, dynamic> prod) {
    final urls = <String>[];
    final images = prod['images'];
    if (images is List) {
      for (final img in images) {
        final raw = img is Map ? img['url']?.toString() : img?.toString();
        final resolved = _resolveUrl(raw);
        if (resolved != null && !urls.contains(resolved)) urls.add(resolved);
      }
    }
    final single = _resolveUrl(prod['imageUrl']?.toString() ?? prod['image_url']?.toString());
    if (single != null && !urls.contains(single)) urls.insert(0, single);
    return urls;
  }

  int _availableQty(Map<String, dynamic> prod) {
    final inv = prod['inventory'] as Map<String, dynamic>?;
    final raw = prod['stock'] ?? prod['stockQuantity'] ?? prod['availableStock'] ?? inv?['availableStock'];
    if (raw != null) return parseInt(raw, 0);
    final avail = (prod['availability'] ?? inv?['availability'] ?? 'in_stock').toString();
    return avail == 'out_of_stock' ? 0 : 99;
  }

  Future<void> _handleAddToCart({bool buyNow = false}) async {
    final prod = _product;
    if (prod == null) return;
    final maxStock = _availableQty(prod);
    if (maxStock <= 0) {
      showAppSnackBar(context, 'This item is currently out of stock', isError: true);
      return;
    }

    setState(() => _busyCart = true);
    try {
      await context.read<CustomerPortalProvider>().setCartItem(widget.productId, _selectedQty);
      if (!mounted) return;
      if (buyNow) {
        Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalCheckoutScreen()));
      } else {
        showAppSnackBar(context, 'Added $_selectedQty unit(s) to your cart');
      }
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _busyCart = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final prod = _product;
    final isWishlisted = portal.isWishlisted(widget.productId);
    final cartCount = portal.cartItemCount;

    if (prod == null && _loading) {
      return Scaffold(
        backgroundColor: AppColors.bg,
        appBar: AppBar(title: const Text('Product Details')),
        body: Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 4)),
      );
    }

    if (prod == null) {
      return Scaffold(
        backgroundColor: AppColors.bg,
        appBar: AppBar(title: const Text('Product Details')),
        body: Center(
          child: EmptyState(
            icon: Icons.inventory_2_outlined,
            title: 'Product Not Found',
            subtitle: 'This item may have been removed by the shop.',
            buttonLabel: 'Go Back',
            onButtonPressed: () => Navigator.pop(context),
          ),
        ),
      );
    }

    final name = prod['name']?.toString() ?? 'Product';
    final sku = prod['sku']?.toString() ?? prod['code']?.toString() ?? 'N/A';
    final brand = (prod['brand'] ?? prod['company'] ?? '').toString().trim();
    final catName = prod['category'] is Map ? (prod['category']['name']?.toString() ?? '') : (prod['categoryName']?.toString() ?? '');
    final subcatName = prod['subcategory'] is Map
        ? (prod['subcategory']['name']?.toString() ?? '')
        : (prod['subcategoryName']?.toString() ?? '');
    final desc = (prod['description'] ?? prod['spec'] ?? '').toString().trim();

    final rawModels = prod['compatibleModels'] is List
        ? (prod['compatibleModels'] as List).map((e) => e.toString()).toList()
        : (prod['model']?.toString() ?? '')
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList();

    final pricing = prod['pricing'] as Map<String, dynamic>?;
    final livePrice = parseDouble(prod['livePrice'] ?? prod['live_price']);
    final price = livePrice > 0
        ? livePrice
        : parseDouble(prod['price'] ?? pricing?['sellingPriceInclTax'] ?? prod['sellingPrice'] ?? prod['selling_price']);
    final mrp = parseDouble(pricing?['mrp'] ?? prod['mrp']);
    final off = mrp > price && price > 0 ? (((mrp - price) / mrp) * 100).round() : 0;

    final inv = prod['inventory'] as Map<String, dynamic>?;
    final avail = (prod['availability'] ?? inv?['availability'] ?? 'in_stock').toString();
    final stockRaw = prod['stock'] ?? prod['stockQuantity'] ?? inv?['availableStock'];
    final maxStock = _availableQty(prod);
    final inStock = avail != 'out_of_stock' && maxStock > 0;

    final imgs = _extractImages(prod);
    final related = (prod['relatedProducts'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => Navigator.pop(context),
        ),
        title: Text(
          name,
          style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w700),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          IconButton(
            tooltip: isWishlisted ? 'Remove from wishlist' : 'Add to wishlist',
            icon: Icon(
              isWishlisted ? Icons.favorite_rounded : Icons.favorite_border_rounded,
              color: isWishlisted ? Colors.redAccent : Colors.white,
            ),
            onPressed: () async {
              final added = await portal.toggleWishlist(prod);
              if (mounted) {
                showAppSnackBar(context, added ? 'Saved to Wishlist' : 'Removed from Wishlist');
              }
            },
          ),
          IconButton(
            tooltip: 'Cart',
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
      body: ListView(
        padding: const EdgeInsets.only(bottom: 100),
        children: [
          // ── 1. Multi-Image Gallery ──
          Container(
            color: Colors.white,
            height: 270,
            child: imgs.isEmpty
                ? const Center(
                    child: Icon(Icons.inventory_2_outlined, size: 72, color: AppColors.slate400),
                  )
                : Stack(
                    children: [
                      PageView.builder(
                        itemCount: imgs.length,
                        onPageChanged: (i) => setState(() => _activeImg = i),
                        itemBuilder: (_, i) => Padding(
                          padding: const EdgeInsets.all(20),
                          child: Image.network(
                            imgs[i],
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, size: 64, color: AppColors.slate400),
                          ),
                        ),
                      ),
                      if (imgs.length > 1)
                        Positioned(
                          bottom: 12,
                          left: 0,
                          right: 0,
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: List.generate(
                              imgs.length,
                              (i) => Container(
                                width: _activeImg == i ? 18 : 7,
                                height: 7,
                                margin: const EdgeInsets.symmetric(horizontal: 3),
                                decoration: BoxDecoration(
                                  color: _activeImg == i ? AppColors.brand600 : AppColors.border,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
          ),

          const Divider(height: 1, color: AppColors.border),

          // ── 2. Core Details Card ──
          Container(
            color: Colors.white,
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (catName.isNotEmpty) Pill(catName, tone: Tone.brand),
                    if (subcatName.isNotEmpty) Pill(subcatName, tone: Tone.info),
                    if (brand.isNotEmpty) Pill(brand, tone: Tone.neutral),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  name,
                  style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: AppColors.forest),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Text('SKU: $sku', style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 10),
                    StatusChip(
                      label: !inStock
                          ? 'OUT OF STOCK'
                          : avail == 'low_stock'
                              ? (stockRaw != null ? 'ONLY $stockRaw LEFT' : 'LOW STOCK')
                              : (stockRaw != null ? '$stockRaw IN STOCK' : 'IN STOCK'),
                      variant: !inStock
                          ? StatusChipVariant.danger
                          : avail == 'low_stock'
                              ? StatusChipVariant.warning
                              : StatusChipVariant.success,
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    AmountText(amount: price, fontSize: 25, fontWeight: FontWeight.w900, color: AppColors.forest),
                    if (mrp > price) ...[
                      const SizedBox(width: 10),
                      Text(
                        '₹${mrp.toStringAsFixed(0)}',
                        style: const TextStyle(
                          fontSize: 15,
                          color: AppColors.textSecondary,
                          decoration: TextDecoration.lineThrough,
                        ),
                      ),
                    ],
                    if (off > 0) ...[
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: AppColors.successBg, borderRadius: BorderRadius.circular(6)),
                        child: Text(
                          '$off% OFF',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppColors.success),
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),

          // ── 3. Compatible Mobile Models ──
          if (rawModels.isNotEmpty) ...[
            const SizedBox(height: 10),
            AppCard(
              margin: const EdgeInsets.symmetric(horizontal: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'COMPATIBLE MOBILE MODELS',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary, letterSpacing: 0.5),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: rawModels.map((m) => Pill(m, tone: Tone.info)).toList(),
                  ),
                ],
              ),
            ),
          ],

          // ── 4. Description & Specifications ──
          const SizedBox(height: 10),
          AppCard(
            margin: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Description & Specifications', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: AppColors.forest)),
                const SizedBox(height: 8),
                Text(
                  desc.isNotEmpty ? desc : 'Genuine product supplied with shop quality assurance.',
                  style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.45),
                ),
                const Divider(height: 20),
                _specRow('Brand / Company', brand.isNotEmpty ? brand : 'Standard'),
                if (catName.isNotEmpty) _specRow('Category', catName),
                if (subcatName.isNotEmpty) _specRow('Subcategory', subcatName),
                _specRow('Unit', prod['unit']?.toString() ?? 'PCS'),
                _specRow('SKU Code', sku),
              ],
            ),
          ),

          // ── 5. Related Products ──
          if (related.isNotEmpty) ...[
            const SizedBox(height: 18),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Text('Related Products', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: AppColors.forest)),
            ),
            const SizedBox(height: 10),
            SizedBox(
              height: 310,
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                scrollDirection: Axis.horizontal,
                itemCount: related.length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (_, idx) {
                  final rp = related[idx];
                  final rpId = parseInt(rp['id']);
                  return SizedBox(
                    width: 162,
                    child: ProductGridCard(
                      name: rp['name']?.toString() ?? 'Item',
                      spec: rp['sku']?.toString() ?? '',
                      company: rp['brand']?.toString(),
                      imageUrl: _resolveUrl(rp['imageUrl']?.toString()),
                      price: parseDouble(rp['price']),
                      stock: parseInt(rp['stock'], rp['availability'] == 'out_of_stock' ? 0 : 99),
                      onTap: () => Navigator.pushReplacement(
                        context,
                        MaterialPageRoute(builder: (_) => PortalProductDetailScreen(productId: rpId, initialProduct: rp)),
                      ),
                      actionLabel: 'View',
                      onAction: () => Navigator.pushReplacement(
                        context,
                        MaterialPageRoute(builder: (_) => PortalProductDetailScreen(productId: rpId, initialProduct: rp)),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
          decoration: const BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: AppColors.border)),
          ),
          child: Row(
            children: [
              // Qty Stepper
              Container(
                decoration: BoxDecoration(
                  color: AppColors.bg,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      icon: const Icon(Icons.remove, size: 18),
                      constraints: const BoxConstraints(minWidth: 36, minHeight: 40),
                      onPressed: (!inStock || _selectedQty <= 1) ? null : () => setState(() => _selectedQty--),
                    ),
                    Text('$_selectedQty', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                    IconButton(
                      icon: const Icon(Icons.add, size: 18),
                      constraints: const BoxConstraints(minWidth: 36, minHeight: 40),
                      onPressed: (!inStock || _selectedQty >= maxStock) ? null : () => setState(() => _selectedQty++),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.brand700,
                    side: const BorderSide(color: AppColors.brand600, width: 1.4),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: (!inStock || _busyCart) ? null : () => _handleAddToCart(buyNow: false),
                  child: const Text('Add to Cart', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.brand600,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: (!inStock || _busyCart) ? null : () => _handleAddToCart(buyNow: true),
                  child: Text(inStock ? 'Buy Now' : 'Out of Stock', style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _specRow(String k, String v) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          SizedBox(
            width: 120,
            child: Text(k, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
          ),
          Expanded(
            child: Text(v, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.textPrimary)),
          ),
        ],
      ),
    );
  }
}

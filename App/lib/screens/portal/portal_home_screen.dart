import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/product_grid_card.dart';
import 'portal_cart_screen.dart';
import 'portal_catalog_screen.dart';
import 'portal_ledger_screen.dart';
import 'portal_notifications_screen.dart';
import 'portal_product_detail_screen.dart';
import 'portal_shop_picker_screen.dart';

/// Screen 3: Customer Storefront Home:
/// - Selected Shop header (tap to switch shop) + Search + Cart & Notifications badges
/// - Promotional banners, Category tiles, Featured, Best-Selling, New Arrivals,
///   Special Offers, Recently Viewed, and Recommended product rails from backend APIs.
class PortalHomeScreen extends StatefulWidget {
  const PortalHomeScreen({super.key});

  @override
  State<PortalHomeScreen> createState() => _PortalHomeScreenState();
}

class _PortalHomeScreenState extends State<PortalHomeScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  final TextEditingController _searchCtrl = TextEditingController();

  bool _loading = true;
  List<Map<String, dynamic>> _categories = [];
  List<Map<String, dynamic>> _featured = [];
  List<Map<String, dynamic>> _bestSelling = [];
  List<Map<String, dynamic>> _newArrivals = [];
  List<Map<String, dynamic>> _offers = [];
  List<Map<String, dynamic>> _recommended = [];

  @override
  void initState() {
    super.initState();
    _loadStorefront();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadStorefront() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _service.getCategories().catchError((_) => <Map<String, dynamic>>[]),
        _service.getProducts(sort: 'popular', page: 1, limit: 10).catchError((_) => <String, dynamic>{}),
        _service.getProducts(sort: 'newest', page: 1, limit: 10).catchError((_) => <String, dynamic>{}),
        _service.getProducts(sort: 'discount', page: 1, limit: 10).catchError((_) => <String, dynamic>{}),
        _service.getProducts(page: 1, limit: 12).catchError((_) => <String, dynamic>{}),
      ]);

      List<Map<String, dynamic>> extractList(dynamic res) {
        if (res is Map && res['data'] is List) {
          return (res['data'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        }
        return [];
      }

      if (!mounted) return;
      final pop = extractList(results[1]);
      final newest = extractList(results[2]);
      final disc = extractList(results[3]).where((p) {
        final mrp = parseDouble(p['mrp']);
        final price = parseDouble(p['price']);
        return (mrp > price && price > 0) || parseDouble(p['discountPercent']) > 0;
      }).toList();
      final all = extractList(results[4]);

      setState(() {
        _categories = results[0] as List<Map<String, dynamic>>;
        _featured = (all.isNotEmpty ? all : newest).take(8).toList();
        _bestSelling = pop.isNotEmpty ? pop : all.take(8).toList();
        _newArrivals = newest;
        _offers = disc;
        _recommended = all.reversed.take(8).toList();
      });
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  String? _resolveUrl(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final clean = raw.trim();
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return clean.startsWith('/') ? '$origin$clean' : '$origin/$clean';
  }

  void _openCatalog({int? categoryId, String? search, String? sort}) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PortalCatalogScreen(
          initialCategoryId: categoryId,
          initialSearch: search,
          initialSort: sort,
        ),
      ),
    );
  }

  void _openProductDetail(Map<String, dynamic> prod) {
    final id = parseInt(prod['id']);
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => PortalProductDetailScreen(productId: id, initialProduct: prod)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final customer = portal.customer;
    final customerName = customer?['name']?.toString() ?? 'Customer';
    final shopName = (customer?['shop'] is Map
            ? customer!['shop']['name']?.toString()
            : customer?['shopName']?.toString()) ??
        'NSYU Store';
    final shopAddress = customer?['shop'] is Map ? (customer!['shop']['address']?.toString() ?? '') : '';
    final cartCount = portal.cartItemCount;
    final unread = portal.unreadNotifications;
    final balance = portal.currentBalance;
    final announcement = portal.policies?['announcement']?.toString().trim() ?? '';

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        titleSpacing: 16,
        title: InkWell(
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalShopPickerScreen()))
              .then((switched) {
            if (switched == true && mounted) _loadStorefront();
          }),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.location_on_outlined, size: 15, color: AppColors.brand200),
                  const SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      shopName,
                      style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: AppColors.brand100),
                ],
              ),
              Text(
                shopAddress.isNotEmpty ? shopAddress : 'Hi $customerName · Tap to switch shop',
                style: const TextStyle(color: AppColors.brand100, fontSize: 11),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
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
          IconButton(
            tooltip: 'Notifications',
            icon: Badge(
              isLabelVisible: unread > 0,
              label: Text('$unread'),
              backgroundColor: AppColors.warning,
              child: const Icon(Icons.notifications_outlined, color: Colors.white),
            ),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalNotificationsScreen()))
                .then((_) => portal.refreshAll()),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.brand600,
        onRefresh: () async {
          await portal.refreshAll();
          await _loadStorefront();
        },
        child: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            // ── Search Bar ──
            Container(
              color: Colors.white,
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
              child: TextField(
                controller: _searchCtrl,
                textInputAction: TextInputAction.search,
                onSubmitted: (q) => _openCatalog(search: q.trim()),
                decoration: InputDecoration(
                  hintText: 'Search accessories, models, SKU...',
                  prefixIcon: const Icon(Icons.search_rounded, size: 20),
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.tune_rounded, size: 20, color: AppColors.brand600),
                    onPressed: () => _openCatalog(search: _searchCtrl.text.trim()),
                  ),
                  filled: true,
                  fillColor: AppColors.bg,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: AppColors.border),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: AppColors.border),
                  ),
                ),
              ),
            ),

            // ── Promotional Banners Carousel ──
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 0),
              child: SizedBox(
                height: 138,
                child: PageView(
                  children: [
                    _bannerCard(
                      gradient: AppGradients.primary,
                      tag: 'SHOP STOREFRONT',
                      title: shopName,
                      subtitle: announcement.isNotEmpty
                          ? announcement
                          : 'Genuine parts & mobile accessories ready for pickup or delivery.',
                      cta: 'Shop Now',
                      onTap: () => _openCatalog(),
                    ),
                    if (_offers.isNotEmpty)
                      _bannerCard(
                        gradient: const LinearGradient(colors: [Color(0xFF0F172A), Color(0xFF1E3A8A)]),
                        tag: 'SPECIAL OFFERS',
                        title: _offers.first['name']?.toString() ?? 'Trending Deals',
                        subtitle: 'Save up to ${parseDouble(_offers.first['discountPercent']).toStringAsFixed(0)}% on selected items today.',
                        cta: 'View Offers',
                        onTap: () => _openCatalog(sort: 'discount'),
                      ),
                    if (_newArrivals.isNotEmpty)
                      _bannerCard(
                        gradient: const LinearGradient(colors: [Color(0xFF065F46), Color(0xFF059669)]),
                        tag: 'NEW ARRIVALS',
                        title: _newArrivals.first['name']?.toString() ?? 'Fresh Stock Arrived',
                        subtitle: 'Explore newest accessories added to $shopName.',
                        cta: 'Explore New',
                        onTap: () => _openCatalog(sort: 'newest'),
                      ),
                  ],
                ),
              ),
            ),

            // ── Categories Strip ──
            if (_categories.isNotEmpty) ...[
              _sectionHeader('Categories', 'All', () => portal.switchTab(1)),
              SizedBox(
                height: 102,
                child: ListView.separated(
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  scrollDirection: Axis.horizontal,
                  itemCount: _categories.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 10),
                  itemBuilder: (_, idx) {
                    final cat = _categories[idx];
                    final img = _resolveUrl(cat['imageUrl']?.toString());
                    return InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => _openCatalog(categoryId: parseInt(cat['id'])),
                      child: SizedBox(
                        width: 80,
                        child: Column(
                          children: [
                            Container(
                              width: 60,
                              height: 60,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: AppColors.border),
                                boxShadow: AppShadows.card,
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: img != null
                                  ? Image.network(img, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.category_outlined, color: AppColors.brand600))
                                  : const Icon(Icons.category_outlined, color: AppColors.brand600),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              cat['name']?.toString() ?? '',
                              maxLines: 2,
                              textAlign: TextAlign.center,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppColors.forest, height: 1.15),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],

            // ── Compact Khata / Orders Status Strip ──
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 0),
              child: AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalLedgerScreen())),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(color: AppColors.brand50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.account_balance_wallet_outlined, size: 18, color: AppColors.brand700),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Shop Khata & Bills', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.forest)),
                          Text(
                            balance > 0 ? 'Balance due: ₹${balance.toStringAsFixed(0)}' : 'No dues pending',
                            style: TextStyle(fontSize: 11.5, color: balance > 0 ? AppColors.danger : AppColors.success, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () => portal.switchTab(2),
                      child: const Text('My Orders', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                  ],
                ),
              ),
            ),

            if (_loading && _featured.isEmpty)
              Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 3)),

            if (_featured.isNotEmpty) _productRail(context, portal, 'Featured Products', _featured, sortKey: ''),
            if (_bestSelling.isNotEmpty) _productRail(context, portal, 'Best-Selling Products', _bestSelling, sortKey: 'popular'),
            if (_newArrivals.isNotEmpty) _productRail(context, portal, 'New Arrivals', _newArrivals, sortKey: 'newest'),
            if (_offers.isNotEmpty) _productRail(context, portal, 'Special Offers', _offers, sortKey: 'discount'),
            if (portal.recentlyViewed.isNotEmpty) _productRail(context, portal, 'Recently Viewed', portal.recentlyViewed),
            if (_recommended.isNotEmpty) _productRail(context, portal, 'Recommended For You', _recommended, sortKey: ''),
          ],
        ),
      ),
    );
  }

  Widget _bannerCard({
    required Gradient gradient,
    required String tag,
    required String title,
    required String subtitle,
    required String cta,
    required VoidCallback onTap,
  }) {
    return Container(
      margin: const EdgeInsets.only(right: 6),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: gradient,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(tag, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.brand200, letterSpacing: 1)),
                const SizedBox(height: 4),
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Colors.white)),
                const SizedBox(height: 4),
                Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: Colors.white70)),
              ],
            ),
          ),
          const SizedBox(width: 10),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppColors.forest,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: onTap,
            child: Text(cta, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }

  Widget _sectionHeader(String title, String action, VoidCallback onAction) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 12, 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: AppColors.forest)),
          TextButton(onPressed: onAction, child: Text(action, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700))),
        ],
      ),
    );
  }

  Widget _productRail(
    BuildContext context,
    CustomerPortalProvider portal,
    String title,
    List<Map<String, dynamic>> items, {
    String? sortKey,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _sectionHeader(
          title,
          sortKey != null ? 'See All' : '${items.length}',
          sortKey != null ? () => _openCatalog(sort: sortKey) : () => _openCatalog(),
        ),
        SizedBox(
          height: ProductGridCard.extentFor(165),
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            scrollDirection: Axis.horizontal,
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (_, idx) {
              final prod = items[idx];
              final prodId = parseInt(prod['id']);
              final name = prod['name']?.toString() ?? 'Product';
              final sku = prod['sku']?.toString() ?? prod['code']?.toString() ?? '';
              final brand = (prod['brand'] ?? prod['company'] ?? '').toString().trim();
              final attrs = prod['category_attributes'] is Map ? prod['category_attributes'] as Map : const {};
              final box = (prod['box_number'] ?? attrs['box'] ?? '').toString().trim();
              final rack = (prod['rack_number'] ?? attrs['rack'] ?? '').toString().trim();
              final price = parseDouble(prod['livePrice'] ?? prod['live_price']) > 0
                  ? parseDouble(prod['livePrice'] ?? prod['live_price'])
                  : parseDouble(prod['price'] ?? prod['sellingPrice'] ?? prod['selling_price']);
              final inv = prod['inventory'] as Map<String, dynamic>?;
              final stockRaw = prod['stock'] ?? prod['stockQuantity'] ?? inv?['availableStock'];
              final stock = stockRaw != null ? parseInt(stockRaw) : (prod['availability'] == 'out_of_stock' ? 0 : 99);
              final qtyInCart = portal.getItemQuantityInCart(prodId);

              return SizedBox(
                width: 165,
                child: ProductGridCard(
                  name: name,
                  spec: sku,
                  company: brand.isNotEmpty ? brand : null,
                  boxNumber: box.isNotEmpty ? box : null,
                  rackNumber: rack.isNotEmpty ? rack : null,
                  imageUrl: _resolveUrl(prod['imageUrl']?.toString()),
                  price: price,
                  stock: stock,
                  stockLabel: stock <= 0 ? 'Out' : (stockRaw != null ? '$stock left' : 'In stock'),
                  stockOkOverride: stock > 0,
                  isFav: portal.isWishlisted(prodId),
                  onToggleFav: () async {
                    await portal.toggleWishlist(prod);
                  },
                  onTap: () => _openProductDetail(prod),
                  actionLabel: stock > 0 ? 'Add' : 'Out',
                  onAction: stock > 0
                      ? () => portal.setCartItem(prodId, 1).catchError((e) {
                            if (context.mounted) showAppSnackBar(context, '$e', isError: true);
                          })
                      : null,
                  cartQty: qtyInCart,
                  onDecrement: () => portal.setCartItem(prodId, qtyInCart - 1),
                  onIncrement: qtyInCart >= stock ? null : () => portal.setCartItem(prodId, qtyInCart + 1),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

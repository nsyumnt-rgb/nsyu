import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../core/utils/debouncer.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/cart_qty_dialog.dart';
import '../../widgets/page_chrome.dart';
import '../../widgets/product_grid_card.dart';
import 'portal_cart_screen.dart';

/// Customer Portal Catalog styled to match Shop Products (`CatalogScreen` + website `PortalCatalog`):
/// - Clean top bar with search, filter/sort sheet, grid/list toggle & cart badge
/// - Horizontal category chips (`All` + category counts)
/// - 2-column `ProductGridCard` grid (plus optional List view) with live price,
///   MRP discount chip, stock badge, emerald `Add` / `[-] qty [+]` stepper, and
///   full Product Details sheet on tap.
class PortalCatalogScreen extends StatefulWidget {
  const PortalCatalogScreen({super.key});

  @override
  State<PortalCatalogScreen> createState() => _PortalCatalogScreenState();
}

class _PortalCatalogScreenState extends State<PortalCatalogScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  final TextEditingController _searchCtrl = TextEditingController();
  final Debouncer _debouncer = Debouncer(delay: const Duration(milliseconds: 280));

  List<Map<String, dynamic>> _categories = [];
  int? _selectedCategoryId;
  List<Map<String, dynamic>> _products = [];
  bool _loading = true;
  bool _isListView = false;
  String _sort = '';
  double? _minPrice;
  double? _maxPrice;
  int _page = 1;
  int _totalPages = 1;
  final Set<int> _favorites = {};

  @override
  void initState() {
    super.initState();
    _loadCategories();
    _loadProducts();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _debouncer.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final cats = await _service.getCategories();
      if (mounted) setState(() => _categories = cats);
    } catch (_) {}
  }

  Future<void> _loadProducts() async {
    setState(() => _loading = true);
    try {
      final res = await _service.getProducts(
        search: _searchCtrl.text.trim().isNotEmpty ? _searchCtrl.text.trim() : null,
        categoryId: _selectedCategoryId,
        sort: _sort.isNotEmpty ? _sort : null,
        minPrice: _minPrice,
        maxPrice: _maxPrice,
        page: _page,
        limit: 100,
      );
      if (mounted) {
        final list = (res['data'] as List<dynamic>?)?.map((e) => e as Map<String, dynamic>).toList() ?? [];
        final pagination = (res['pagination'] ?? res['meta']) as Map<String, dynamic>?;
        setState(() {
          _products = list;
          _totalPages = parseInt(pagination?['pages'] ?? pagination?['totalPages'], 1);
        });
      }
    } catch (_) {
      if (mounted) setState(() => _products = []);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  static String? _resolveImageUrl(Map<String, dynamic> prod) {
    String? raw = prod['imageUrl']?.toString() ?? prod['image_url']?.toString();
    if (raw == null || raw.trim().isEmpty) {
      final images = prod['images'];
      if (images is List && images.isNotEmpty) {
        Map? primary;
        for (final i in images) {
          if (i is Map && (i['is_primary'] == true || i['is_primary'] == 1)) {
            primary = i;
            break;
          }
        }
        final first = primary ?? images.first;
        raw = first is Map ? first['url']?.toString() : first?.toString();
      }
    }
    if (raw == null || raw.trim().isEmpty) return null;
    raw = raw.trim();
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return raw.startsWith('/') ? '$origin$raw' : '$origin/$raw';
  }

  static ({String company, String box, String rack, String model}) _extractMeta(Map<String, dynamic> prod) {
    final attrs = prod['category_attributes'] is Map ? prod['category_attributes'] as Map : const {};
    final company = (prod['company'] ?? attrs['company'] ?? prod['brand'] ?? attrs['brand'] ?? '').toString().trim();
    final box = (prod['box_number'] ?? prod['boxNumber'] ?? attrs['box'] ?? attrs['box_number'] ?? '').toString().trim();
    final rack = (prod['rack_number'] ?? prod['rackNumber'] ?? attrs['rack'] ?? attrs['rack_number'] ?? '').toString().trim();
    final model = (prod['model'] ?? attrs['model'] ?? '').toString().trim();
    return (company: company, box: box, rack: rack, model: model);
  }

  static double _effectivePrice(Map<String, dynamic> prod) {
    final pricing = prod['pricing'] as Map<String, dynamic>?;
    final live = parseDouble(prod['livePrice'] ?? prod['live_price']);
    if (live > 0) return live;
    return parseDouble(
      prod['price'] ??
          pricing?['sellingPriceInclTax'] ??
          pricing?['unitPrice'] ??
          prod['sellingPrice'] ??
          prod['selling_price'],
    );
  }

  static int _purchasableStock(Map<String, dynamic> prod) {
    final inv = prod['inventory'] as Map<String, dynamic>?;
    final raw = prod['stock'] ?? prod['stockQuantity'] ?? prod['availableStock'] ?? inv?['availableStock'];
    if (raw != null) return parseInt(raw, 0);
    return _availability(prod) == 'out_of_stock' ? 0 : 99;
  }

  static String _availability(Map<String, dynamic> prod) {
    final inv = prod['inventory'] as Map<String, dynamic>?;
    return (prod['availability'] ?? inv?['availability'] ?? 'in_stock').toString();
  }

  static ({String label, bool ok, int qty}) _stockDisplay(Map<String, dynamic> prod) {
    final inv = prod['inventory'] as Map<String, dynamic>?;
    final raw = prod['stock'] ?? prod['stockQuantity'] ?? prod['availableStock'] ?? inv?['availableStock'];
    final availability = _availability(prod);
    if (raw == null) {
      if (availability == 'out_of_stock') return (label: 'Out', ok: false, qty: 0);
      if (availability == 'low_stock') return (label: 'Low', ok: true, qty: 5);
      return (label: 'In stock', ok: true, qty: 99);
    }
    final q = parseInt(raw, 0);
    if (q <= 0) return (label: 'Out', ok: false, qty: 0);
    if (q <= 5) return (label: 'Low $q', ok: false, qty: q);
    return (label: '$q in stock', ok: true, qty: q);
  }

  static Widget _buildStockBadge(Map<String, dynamic> prod) {
    final info = _stockDisplay(prod);
    if (info.label == 'Out') {
      return const StatusChip(label: 'Out of Stock', variant: StatusChipVariant.danger);
    }
    if (!info.ok || info.label == 'Low') {
      return StatusChip(label: info.label == 'Low' ? 'Few left' : '${info.qty} left', variant: StatusChipVariant.warning);
    }
    return StatusChip(label: info.label, variant: StatusChipVariant.success);
  }

  Future<void> _setQty(int prodId, int qty, int maxStock) async {
    final portal = context.read<CustomerPortalProvider>();
    if (qty > maxStock) {
      showAppSnackBar(context, 'Only $maxStock available in stock', isError: true);
      return;
    }
    try {
      await portal.setCartItem(prodId, qty);
    } catch (e) {
      if (mounted) showAppSnackBar(context, '$e', isError: true);
    }
  }

  Future<void> _typeQty(int prodId, String name, int current, int maxStock) async {
    final qty = await showCartQtyDialog(
      context,
      productName: name,
      current: current,
      max: maxStock < 99 ? maxStock : null,
    );
    if (qty != null && mounted) {
      await _setQty(prodId, qty, maxStock);
    }
  }

  void _openFilterSheet() {
    final minCtrl = TextEditingController(text: _minPrice?.toStringAsFixed(0) ?? '');
    final maxCtrl = TextEditingController(text: _maxPrice?.toStringAsFixed(0) ?? '');
    var tempSort = _sort;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Filter & Sort Catalog', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        TextButton(
                          onPressed: () {
                            Navigator.pop(ctx);
                            setState(() {
                              _sort = '';
                              _minPrice = null;
                              _maxPrice = null;
                              _selectedCategoryId = null;
                              _page = 1;
                            });
                            _loadProducts();
                          },
                          child: const Text('Reset All'),
                        ),
                        IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                      ],
                    ),
                  ],
                ),
                const Divider(),
                const SizedBox(height: 6),
                const Text('PRICE RANGE (₹)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: minCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Min Price', prefixText: '₹ ', isDense: true),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: maxCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Max Price', prefixText: '₹ ', isDense: true),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                const Text('SORT BY', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final opt in const [
                      ('', 'Relevance'),
                      ('newest', 'Latest'),
                      ('price_asc', 'Price: Low → High'),
                      ('price_desc', 'Price: High → Low'),
                      ('popular', 'Best Selling'),
                      ('discount', 'Biggest Discount'),
                    ])
                      ChoiceChip(
                        label: Text(opt.$2, style: const TextStyle(fontSize: 12)),
                        selected: tempSort == opt.$1,
                        selectedColor: const Color(0xFFD1FAE5),
                        onSelected: (_) => setD(() => tempSort = opt.$1),
                      ),
                  ],
                ),
                const SizedBox(height: 18),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: AppColors.brand600, padding: const EdgeInsets.symmetric(vertical: 13)),
                  onPressed: () {
                    Navigator.pop(ctx);
                    setState(() {
                      _sort = tempSort;
                      _minPrice = double.tryParse(minCtrl.text.trim());
                      _maxPrice = double.tryParse(maxCtrl.text.trim());
                      _page = 1;
                    });
                    _loadProducts();
                  },
                  child: const Text('Apply', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showProductDetails(Map<String, dynamic> prod) {
    final portal = context.read<CustomerPortalProvider>();
    final prodId = parseInt(prod['id']);
    final name = prod['name']?.toString() ?? prod['desc']?.toString() ?? 'Product';
    final sku = prod['sku']?.toString() ?? prod['code']?.toString() ?? 'N/A';
    final meta = _extractMeta(prod);
    final brand = meta.company;
    final catName = prod['category'] is Map ? prod['category']['name']?.toString() ?? '' : (prod['categoryName']?.toString() ?? '');
    final desc = prod['description']?.toString() ?? prod['spec']?.toString() ?? 'No description available.';
    final pricing = prod['pricing'] as Map<String, dynamic>?;
    final price = _effectivePrice(prod);
    final mrp = parseDouble(pricing?['mrp'] ?? prod['mrp']);
    final off = mrp > price && price > 0 ? (((mrp - price) / mrp) * 100).round() : 0;
    final gst = parseDouble(prod['gstPercent'] ?? pricing?['gstPercent']);
    final stock = _purchasableStock(prod);
    final imageUrl = _resolveImageUrl(prod);

    int selectedQty = 1;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(color: AppColors.border, borderRadius: BorderRadius.circular(2)),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  height: 190,
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: AppColors.bg,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppColors.border),
                  ),
                  padding: const EdgeInsets.all(12),
                  child: imageUrl != null && imageUrl.isNotEmpty
                      ? Image.network(imageUrl, fit: BoxFit.contain, errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, size: 56, color: AppColors.textSecondary))
                      : const Center(child: Icon(Icons.image_outlined, size: 64, color: AppColors.textSecondary)),
                ),
                const SizedBox(height: 14),
                if (catName.isNotEmpty || brand.isNotEmpty || meta.box.isNotEmpty || meta.rack.isNotEmpty)
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      if (catName.isNotEmpty) Pill(catName, tone: Tone.brand),
                      if (brand.isNotEmpty) Pill(brand, tone: Tone.neutral),
                      if (meta.box.isNotEmpty) Pill('Box ${meta.box}', tone: Tone.warning),
                      if (meta.rack.isNotEmpty) Pill('Rack ${meta.rack}', tone: Tone.info),
                    ],
                  ),
                const SizedBox(height: 8),
                Text(name, style: const TextStyle(fontSize: 17.5, fontWeight: FontWeight.w800, color: AppColors.forest)),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Text('SKU: $sku', style: const TextStyle(fontSize: 12, color: AppColors.textSecondary, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 10),
                    _buildStockBadge(prod),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    AmountText(amount: price, fontSize: 22, fontWeight: FontWeight.w900, color: AppColors.forest),
                    if (mrp > price) ...[
                      const SizedBox(width: 8),
                      Text(
                        '₹${mrp.toStringAsFixed(0)}',
                        style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, decoration: TextDecoration.lineThrough),
                      ),
                    ],
                    if (off > 0) ...[
                      const SizedBox(width: 6),
                      Text('$off% off', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.danger)),
                    ],
                    if (gst > 0) ...[
                      const SizedBox(width: 8),
                      Text('Incl. ${gst.toStringAsFixed(0)}% GST', style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    ],
                  ],
                ),
                if (desc.trim().isNotEmpty) ...[
                  const SizedBox(height: 14),
                  const Text('Product Details', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.navy900)),
                  const SizedBox(height: 4),
                  Text(desc, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.4)),
                ],
                const SizedBox(height: 18),
                if (stock > 0) ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Quantity:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: AppColors.navy900)),
                      Container(
                        decoration: BoxDecoration(
                          color: AppColors.bg,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppColors.border),
                        ),
                        child: Row(
                          children: [
                            IconButton(
                              icon: const Icon(Icons.remove, size: 18, color: AppColors.navy900),
                              onPressed: selectedQty > 1 ? () => setSheetState(() => selectedQty--) : null,
                            ),
                            Text('$selectedQty', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                            IconButton(
                              icon: const Icon(Icons.add, size: 18, color: AppColors.navy900),
                              onPressed: selectedQty < stock ? () => setSheetState(() => selectedQty++) : null,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: AppColors.brand600,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    icon: const Icon(Icons.add_shopping_cart_rounded, size: 18),
                    label: Text('Add $selectedQty to Cart (₹${(price * selectedQty).toStringAsFixed(0)})',
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                    onPressed: () async {
                      Navigator.pop(ctx);
                      try {
                        await portal.setCartItem(prodId, selectedQty);
                        if (!mounted) return;
                        showAppSnackBar(context, 'Added $selectedQty unit(s) of $name to cart.');
                      } catch (err) {
                        if (!mounted) return;
                        showAppSnackBar(context, 'Error: $err', isError: true);
                      }
                    },
                  ),
                ] else
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: AppColors.dangerBg, borderRadius: BorderRadius.circular(10)),
                    child: const Center(
                      child: Text('Currently Out of Stock', style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.bold, fontSize: 13)),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final cartCount = portal.cartItemCount;
    final filtersOn = _sort.isNotEmpty || _minPrice != null || _maxPrice != null;
    final activeFilterCount = (_sort.isNotEmpty ? 1 : 0) + ((_minPrice != null || _maxPrice != null) ? 1 : 0);

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Products',
            subtitle: '${_products.length} products available',
            actions: [
              TopBarIconButton(
                icon: _isListView ? Icons.grid_view_rounded : Icons.view_list_rounded,
                tooltip: _isListView ? 'Grid view' : 'List view',
                onTap: () => setState(() => _isListView = !_isListView),
              ),
              TopBarIconButton(
                icon: Icons.shopping_cart_outlined,
                tooltip: 'Cart',
                badge: cartCount,
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalCartScreen())),
              ),
            ],
            bottom: Row(
              children: [
                Expanded(
                  child: AppSearchField(
                    controller: _searchCtrl,
                    hint: 'Search product, SKU or brand',
                    onChanged: (_) {
                      _debouncer.run(() {
                        if (!mounted) return;
                        setState(() => _page = 1);
                        _loadProducts();
                      });
                    },
                  ),
                ),
                const SizedBox(width: 8),
                TopBarIconButton(
                  icon: Icons.tune_rounded,
                  tooltip: 'Filter & sort',
                  active: filtersOn,
                  badge: activeFilterCount,
                  onTap: _openFilterSheet,
                ),
              ],
            ),
          ),

          if (_categories.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 10, bottom: 2),
              child: FilterChipsRow<int?>(
                values: [null, ..._categories.map((c) => parseInt(c['id']))],
                selected: _selectedCategoryId,
                label: (id) {
                  if (id == null) return 'All';
                  final match = _categories.cast<Map<String, dynamic>?>().firstWhere(
                        (c) => parseInt(c?['id']) == id,
                        orElse: () => null,
                      );
                  return match?['name']?.toString() ?? 'Category';
                },
                onSelected: (id) {
                  setState(() {
                    _selectedCategoryId = id;
                    _page = 1;
                  });
                  _loadProducts();
                },
              ),
            ),

          Expanded(
            child: _loading
                ? Padding(
                    padding: const EdgeInsets.all(16),
                    child: SkeletonLoader.list(count: 6),
                  )
                : _products.isEmpty
                    ? EmptyState(
                        icon: Icons.storefront_outlined,
                        title: 'No Products Found',
                        subtitle: 'No active products match your current search or filter.',
                        buttonLabel: 'Reset Filters',
                        onButtonPressed: () {
                          _searchCtrl.clear();
                          setState(() {
                            _selectedCategoryId = null;
                            _sort = '';
                            _minPrice = null;
                            _maxPrice = null;
                            _page = 1;
                          });
                          _loadProducts();
                        },
                      )
                    : RefreshIndicator(
                        color: AppColors.brand600,
                        onRefresh: _loadProducts,
                        child: _isListView ? _buildListView(portal) : _buildGridView(portal),
                      ),
          ),

          if (_totalPages > 1)
            Container(
              color: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  IconButton(
                    icon: const Icon(Icons.chevron_left),
                    onPressed: _page > 1
                        ? () {
                            setState(() => _page--);
                            _loadProducts();
                          }
                        : null,
                  ),
                  Text('Page $_page of $_totalPages', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                  IconButton(
                    icon: const Icon(Icons.chevron_right),
                    onPressed: _page < _totalPages
                        ? () {
                            setState(() => _page++);
                            _loadProducts();
                          }
                        : null,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildGridView(CustomerPortalProvider portal) {
    return LayoutBuilder(
      builder: (ctx, box) => CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
            sliver: SliverToBoxAdapter(
              child: ListCaption('${_products.length} ${_products.length == 1 ? 'product' : 'products'}'),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
            sliver: SliverGrid(
              gridDelegate: productGridDelegate(box.maxWidth),
              delegate: SliverChildBuilderDelegate(
                childCount: _products.length,
                (ctx, idx) {
                  final prod = _products[idx];
                  final prodId = parseInt(prod['id']);
                  final name = prod['name']?.toString() ?? prod['desc']?.toString() ?? 'Product';
                  final sku = prod['sku']?.toString() ?? prod['code']?.toString() ?? '';
                  final brand = prod['brand']?.toString() ?? '';
                  final catName = prod['category'] is Map
                      ? prod['category']['name']?.toString() ?? ''
                      : (prod['categoryName']?.toString() ?? '');
                  final meta = _extractMeta(prod);
                  final price = _effectivePrice(prod);
                  final stock = _purchasableStock(prod);
                  final stockInfo = _stockDisplay(prod);
                  final imgUrl = _resolveImageUrl(prod);
                  final qtyInCart = portal.getItemQuantityInCart(prodId);

                  return ProductGridCard(
                    name: name,
                    spec: ProductGridCard.specLine([sku, catName]),
                    company: meta.company.isNotEmpty ? meta.company : (brand.isNotEmpty ? brand : null),
                    boxNumber: meta.box.isNotEmpty ? meta.box : null,
                    rackNumber: meta.rack.isNotEmpty ? meta.rack : null,
                    imageUrl: imgUrl,
                    price: price,
                    stock: stockInfo.qty,
                    stockLabel: stockInfo.label,
                    stockOkOverride: stockInfo.ok,
                    isFav: _favorites.contains(prodId),
                    onToggleFav: () => setState(() {
                      if (!_favorites.remove(prodId)) _favorites.add(prodId);
                    }),
                    onTap: () => _showProductDetails(prod),
                    actionLabel: stock > 0 ? 'Add' : 'Out',
                    onAction: stock > 0 ? () => _setQty(prodId, 1, stock) : null,
                    cartQty: qtyInCart,
                    onDecrement: () => _setQty(prodId, qtyInCart - 1, stock),
                    onIncrement: qtyInCart >= stock ? null : () => _setQty(prodId, qtyInCart + 1, stock),
                    onQtyTap: () => _typeQty(prodId, name, qtyInCart, stock),
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildListView(CustomerPortalProvider portal) {
    return ListView.separated(
      padding: const EdgeInsets.all(14),
      itemCount: _products.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, idx) {
        final prod = _products[idx];
        final prodId = parseInt(prod['id']);
        final name = prod['name']?.toString() ?? prod['desc']?.toString() ?? 'Product';
        final sku = prod['sku']?.toString() ?? prod['code']?.toString() ?? '';
        final meta = _extractMeta(prod);
        final brand = meta.company.isNotEmpty
            ? meta.company
            : ((prod['category'] is Map ? prod['category']['name']?.toString() : null) ??
                prod['categoryName']?.toString());
        final price = _effectivePrice(prod);
        final stock = _purchasableStock(prod);
        final imageUrl = _resolveImageUrl(prod);
        final qtyInCart = portal.getItemQuantityInCart(prodId);

        return AppCard(
          padding: const EdgeInsets.all(12),
          onTap: () => _showProductDetails(prod),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 76,
                height: 76,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.border),
                ),
                padding: const EdgeInsets.all(4),
                child: imageUrl != null && imageUrl.isNotEmpty
                    ? Image.network(imageUrl, fit: BoxFit.contain, errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, color: AppColors.textSecondary))
                    : const Icon(Icons.image_outlined, color: AppColors.textSecondary),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        if (brand != null && brand.isNotEmpty) Pill(brand.toUpperCase(), tone: Tone.brand) else const SizedBox.shrink(),
                        _buildStockBadge(prod),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      name,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: AppColors.forest),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      ProductGridCard.specLine([
                        'SKU: $sku',
                        if (meta.box.isNotEmpty) 'Box ${meta.box}',
                        if (meta.rack.isNotEmpty) 'Rack ${meta.rack}',
                      ]),
                      style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        AmountText(amount: price, fontSize: 15.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                        if (qtyInCart > 0)
                          Container(
                            decoration: BoxDecoration(
                              color: AppColors.brand600,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                IconButton(
                                  icon: const Icon(Icons.remove, size: 16, color: Colors.white),
                                  padding: EdgeInsets.zero,
                                  constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
                                  onPressed: () => _setQty(prodId, qtyInCart - 1, stock),
                                ),
                                Text('$qtyInCart', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5, color: Colors.white)),
                                IconButton(
                                  icon: const Icon(Icons.add, size: 16, color: Colors.white),
                                  padding: EdgeInsets.zero,
                                  constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
                                  onPressed: qtyInCart < stock ? () => _setQty(prodId, qtyInCart + 1, stock) : null,
                                ),
                              ],
                            ),
                          )
                        else if (stock > 0)
                          FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: AppColors.brand600,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              visualDensity: VisualDensity.compact,
                            ),
                            onPressed: () => _setQty(prodId, 1, stock),
                            child: const Text('+ Add', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                          )
                        else
                          const StatusChip(label: 'OUT OF STOCK', variant: StatusChipVariant.danger),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

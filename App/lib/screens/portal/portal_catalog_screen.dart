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
import 'portal_product_detail_screen.dart';

/// Customer Portal Catalog styled to match Shop Products + E-commerce Storefront:
/// - Filterable by Category, Subcategory, Brand, Mobile Model, Price Range & Availability
/// - Sortable by Popularity, Price Low/High, Newest First, Discount
/// - Synced server-side Wishlist heart & persistent Cart stepper
class PortalCatalogScreen extends StatefulWidget {
  final int? initialCategoryId;
  final int? initialSubcategoryId;
  final String? initialSearch;
  final String? initialSort;

  const PortalCatalogScreen({
    super.key,
    this.initialCategoryId,
    this.initialSubcategoryId,
    this.initialSearch,
    this.initialSort,
  });

  @override
  State<PortalCatalogScreen> createState() => _PortalCatalogScreenState();
}

class _PortalCatalogScreenState extends State<PortalCatalogScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  final TextEditingController _searchCtrl = TextEditingController();
  final Debouncer _debouncer = Debouncer(delay: const Duration(milliseconds: 280));

  List<Map<String, dynamic>> _categories = [];
  int? _selectedCategoryId;
  int? _selectedSubcategoryId;
  String _brandFilter = '';
  String _modelFilter = '';
  bool _onlyInStock = false;
  List<Map<String, dynamic>> _products = [];
  bool _loading = true;
  bool _isListView = false;
  String _sort = '';
  double? _minPrice;
  double? _maxPrice;
  int _page = 1;
  int _totalPages = 1;

  @override
  void initState() {
    super.initState();
    _selectedCategoryId = widget.initialCategoryId;
    _selectedSubcategoryId = widget.initialSubcategoryId;
    _sort = widget.initialSort ?? '';
    if (widget.initialSearch != null && widget.initialSearch!.isNotEmpty) {
      _searchCtrl.text = widget.initialSearch!;
    }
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
        subcategoryId: _selectedSubcategoryId,
        brand: _brandFilter.isNotEmpty ? _brandFilter : null,
        model: _modelFilter.isNotEmpty ? _modelFilter : null,
        availability: _onlyInStock ? 'in_stock' : null,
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
    final brandCtrl = TextEditingController(text: _brandFilter);
    final modelCtrl = TextEditingController(text: _modelFilter);
    var tempSort = _sort;
    var tempInStock = _onlyInStock;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => SafeArea(
          child: SingleChildScrollView(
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
                              _brandFilter = '';
                              _modelFilter = '';
                              _onlyInStock = false;
                              _selectedCategoryId = null;
                              _selectedSubcategoryId = null;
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
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: brandCtrl,
                        decoration: const InputDecoration(labelText: 'Brand / Company', hintText: 'e.g. Apple, Oppo', isDense: true),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: modelCtrl,
                        decoration: const InputDecoration(labelText: 'Mobile Model', hintText: 'e.g. iPhone 13', isDense: true),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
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
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('In Stock Only', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                  value: tempInStock,
                  activeThumbColor: AppColors.brand600,
                  onChanged: (v) => setD(() => tempInStock = v),
                ),
                const SizedBox(height: 8),
                const Text('SORT BY', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final opt in const [
                      ('', 'Relevance'),
                      ('popular', 'Popularity'),
                      ('price_asc', 'Price: Low → High'),
                      ('price_desc', 'Price: High → Low'),
                      ('newest', 'Newest First'),
                      ('discount', 'Best Offers'),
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
                      _brandFilter = brandCtrl.text.trim();
                      _modelFilter = modelCtrl.text.trim();
                      _onlyInStock = tempInStock;
                      _page = 1;
                    });
                    _loadProducts();
                  },
                  child: const Text('Apply Filters', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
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
    final cartCount = portal.cartItemCount;
    final activeFilterCount = (_sort.isNotEmpty ? 1 : 0) +
        ((_minPrice != null || _maxPrice != null) ? 1 : 0) +
        (_brandFilter.isNotEmpty ? 1 : 0) +
        (_modelFilter.isNotEmpty ? 1 : 0) +
        (_onlyInStock ? 1 : 0);
    final filtersOn = activeFilterCount > 0;

    final selectedCatObj = _selectedCategoryId == null
        ? null
        : _categories.cast<Map<String, dynamic>?>().firstWhere(
              (c) => parseInt(c?['id']) == _selectedCategoryId,
              orElse: () => null,
            );
    final subcats = (selectedCatObj?['subcategories'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: selectedCatObj != null ? (selectedCatObj['name']?.toString() ?? 'Products') : 'Products',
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
                    hint: 'Search product, SKU, brand or model',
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
                    _selectedSubcategoryId = null;
                    _page = 1;
                  });
                  _loadProducts();
                },
              ),
            ),

          if (subcats.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4, bottom: 4),
              child: FilterChipsRow<int?>(
                values: [null, ...subcats.map((s) => parseInt(s['id']))],
                selected: _selectedSubcategoryId,
                label: (id) {
                  if (id == null) return 'All Subcategories';
                  final match = subcats.cast<Map<String, dynamic>?>().firstWhere(
                        (s) => parseInt(s?['id']) == id,
                        orElse: () => null,
                      );
                  return match?['name']?.toString() ?? 'Subcategory';
                },
                onSelected: (id) {
                  setState(() {
                    _selectedSubcategoryId = id;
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
                            _selectedSubcategoryId = null;
                            _brandFilter = '';
                            _modelFilter = '';
                            _onlyInStock = false;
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
                    isFav: portal.isWishlisted(prodId),
                    onToggleFav: () async {
                      final saved = await portal.toggleWishlist(prod);
                      if (mounted) {
                        showAppSnackBar(context, saved ? 'Saved to Wishlist' : 'Removed from Wishlist');
                      }
                    },
                    onTap: () => _openProductDetail(prod),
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
          onTap: () => _openProductDetail(prod),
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

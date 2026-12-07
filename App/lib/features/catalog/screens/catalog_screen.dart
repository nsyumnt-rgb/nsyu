import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/utils/debouncer.dart';
import '../../../models/product.dart';
import '../../../navigation/app_navigation.dart';
import '../../../providers/catalog_provider.dart';
import '../../../theme/app_theme.dart';
import '../../../screens/edit_product_screen.dart';
import '../../../screens/order_cart_screen.dart';
import '../../../widgets/app_bottom_nav.dart';
import '../../../widgets/page_chrome.dart';
import '../../../widgets/offline_products_banner.dart';
import '../widgets/catalog_filter_sheet.dart';
import '../../../widgets/product_grid_card.dart';
import '../../../widgets/cart_qty_dialog.dart';

class CatalogScreen extends StatefulWidget {
  final ValueChanged<int>? onNavigate;

  const CatalogScreen({super.key, this.onNavigate});

  @override
  State<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends State<CatalogScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  final Debouncer _debouncer = Debouncer(delay: const Duration(milliseconds: 250));

  String _selectedCategory = 'All';
  String _searchQuery = '';
  CatalogStockFilter _stockFilter = CatalogStockFilter.all;
  CatalogSortOrder _sortOrder = CatalogSortOrder.none;

  final Map<String, int> _quantities = {};
  final Set<String> _favorites = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final provider = context.read<CatalogProvider>();
      if (provider.products.isEmpty) {
        provider.loadProducts();
      }
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _debouncer.dispose();
    super.dispose();
  }

  void _onCategorySelected(String cat) {
    setState(() {
      _selectedCategory = cat;
    });
  }

  void _openFilterSheet() {
    CatalogFilterSheet.show(
      context,
      currentStockFilter: _stockFilter,
      currentSortOrder: _sortOrder,
      onStockFilterChanged: (filter) => setState(() => _stockFilter = filter),
      onSortOrderChanged: (sort) => setState(() => _sortOrder = sort),
    );
  }

  void _addToCart(Product product, CatalogProvider provider, [int? customQty]) {
    final qty = customQty ?? (_quantities[product.code] ?? 1);
    if (qty <= 0) {
      showAppSnackBar(context, 'Please enter a valid quantity', isError: true);
      return;
    }
    _setQty(product, provider, provider.cartQtyFor(product.code) + qty);
  }

  /// Sets the cart quantity (0 removes) and shows why when it is not allowed.
  void _setQty(Product product, CatalogProvider provider, int qty) {
    final error = provider.setCartQty(product, qty);
    if (error != null) showAppSnackBar(context, error, isError: true);
  }

  Future<void> _typeQty(Product product, CatalogProvider provider) async {
    final qty = await showCartQtyDialog(
      context,
      productName: product.desc,
      current: provider.cartQtyFor(product.code),
      max: provider.maxCartQtyFor(product),
    );
    if (qty != null && mounted) _setQty(product, provider, qty);
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<CatalogProvider>();
    final allProducts = provider.products;

    // Offline with nothing saved: wait for the minute retry or the Reload
    // button instead of re-fetching on every rebuild.
    if (allProducts.isEmpty && provider.status != LoadStatus.loading && !provider.productsOffline) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && provider.products.isEmpty && provider.status != LoadStatus.loading && !provider.productsOffline) {
          provider.loadProducts();
        }
      });
    }

    // Filter by search & category
    final query = _searchQuery;
    final cleanQuery = query.replaceAll(RegExp(r'[\s\-_]'), '');
    // Products set to "Marketplace only" or "Hidden" are not offered for billing.
    final filtered = allProducts.where((p) {
      if (!p.isPosVisible) return false;
      if (query.isNotEmpty) {
        final codeClean = p.code.toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');
        final descClean = p.desc.toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');
        final barcodeClean = (p.barcode ?? '').toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');

        final matches = p.desc.toLowerCase().contains(query) ||
            p.code.toLowerCase().contains(query) ||
            p.spec.toLowerCase().contains(query) ||
            p.category.toLowerCase().contains(query) ||
            (p.brand != null && p.brand!.toLowerCase().contains(query)) ||
            (cleanQuery.isNotEmpty && (codeClean.contains(cleanQuery) || descClean.contains(cleanQuery) || barcodeClean.contains(cleanQuery)));
        if (!matches) return false;
      } else {
        if (!_selectedCategory.startsWith('All') && _selectedCategory.isNotEmpty) {
          if (p.category.toLowerCase() != _selectedCategory.toLowerCase()) return false;
        }
      }
      if (_stockFilter == CatalogStockFilter.inStock && p.stock <= 0) return false;
      if (_stockFilter == CatalogStockFilter.outOfStock && p.stock > 0) return false;
      return true;
    }).toList();

    if (_sortOrder == CatalogSortOrder.nameAsc) {
      filtered.sort((a, b) => a.desc.toLowerCase().compareTo(b.desc.toLowerCase()));
    } else if (_sortOrder == CatalogSortOrder.priceAsc) {
      filtered.sort((a, b) => a.slPrice.compareTo(b.slPrice));
    } else if (_sortOrder == CatalogSortOrder.priceDesc) {
      filtered.sort((a, b) => b.slPrice.compareTo(a.slPrice));
    }

    final totalItems = filtered.length;

    // Real categories only; the first chip is "All".
    final categories = <String>['All'];
    for (final c in provider.categories) {
      if (c.isNotEmpty && !categories.any((x) => x.toLowerCase() == c.toLowerCase())) categories.add(c);
    }
    final selectedCategory = categories.firstWhere(
      (c) => c.toLowerCase() == _selectedCategory.toLowerCase(),
      orElse: () => 'All',
    );
    final filtersOn = _stockFilter != CatalogStockFilter.all || _sortOrder != CatalogSortOrder.none;
    final outOfStock = allProducts.where((p) => p.stock <= 0).length;

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: Column(
        children: [
          TabTopBar(
            title: 'Products',
            subtitle: query.isEmpty && selectedCategory == 'All' && !filtersOn
                ? '${allProducts.length} products'
                : '$totalItems of ${allProducts.length} products',
            actions: [
              TopBarIconButton(
                icon: Icons.add_rounded,
                tooltip: 'Add product',
                active: true,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const EditProductScreen(isNew: true)),
                ),
              ),
              TopBarIconButton(
                icon: Icons.shopping_cart_outlined,
                tooltip: 'Cart',
                badge: provider.totalCartQty,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const OrderCartScreen()),
                ),
              ),
            ],
            bottom: Row(
              children: [
                Expanded(
                  child: AppSearchField(
                    controller: _searchCtrl,
                    hint: 'Search name, code or barcode',
                    onChanged: (v) {
                      _debouncer.run(() {
                        if (mounted) setState(() => _searchQuery = v.toLowerCase().trim());
                      });
                    },
                  ),
                ),
                const SizedBox(width: 8),
                TopBarIconButton(
                  icon: Icons.tune_rounded,
                  tooltip: 'Filter & sort',
                  active: filtersOn,
                  badge: filtersOn ? 1 : 0,
                  onTap: _openFilterSheet,
                ),
              ],
            ),
          ),
          if (provider.productsOffline && allProducts.isNotEmpty)
            const OfflineProductsBanner()
          else if (provider.productsLoadedAt != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Row(
                children: [
                  const Icon(Icons.sync_rounded, size: 14, color: AppColors.emerald),
                  const SizedBox(width: 5),
                  Expanded(
                    child: Text(
                      'Last refreshed: ${TimeOfDay.fromDateTime(provider.productsLoadedAt!).format(context)}'
                      ' · ${provider.autoRefreshMinutes > 0 ? 'auto every ${provider.autoRefreshMinutes} min' : 'auto-refresh off'}',
                      style: const TextStyle(fontSize: 11.5, color: Colors.black54),
                    ),
                  ),
                ],
              ),
            ),
          if (categories.length > 1)
            Padding(
              padding: const EdgeInsets.only(top: 10, bottom: 2),
              child: FilterChipsRow<String>(
                values: categories,
                selected: selectedCategory,
                label: (c) => c == 'All' ? 'All (${allProducts.length})' : c,
                onSelected: _onCategorySelected,
              ),
            ),
          Expanded(
            child: totalItems == 0
                ? FillScrollArea(child: _buildEmptyState(provider, allProducts.isEmpty))
                : RefreshIndicator(
                    color: AppColors.brand600,
                    onRefresh: provider.loadProducts,
                    child: LayoutBuilder(
                      builder: (ctx, box) => CustomScrollView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        slivers: [
                          SliverPadding(
                            padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
                            sliver: SliverToBoxAdapter(
                              child: ListCaption(
                                '$totalItems ${totalItems == 1 ? 'product' : 'products'}',
                                trailing: outOfStock > 0 && _stockFilter != CatalogStockFilter.outOfStock
                                    ? InkWell(
                                        onTap: () => setState(() => _stockFilter = CatalogStockFilter.outOfStock),
                                        child: Pill('$outOfStock out of stock', tone: Tone.danger),
                                      )
                                    : null,
                              ),
                            ),
                          ),
                          SliverPadding(
                            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                            sliver: SliverGrid(
                              gridDelegate: productGridDelegate(box.maxWidth),
                              delegate: SliverChildBuilderDelegate(
                                childCount: filtered.length,
                                (ctx, i) {
                                  final item = filtered[i];
                                  final inCart = provider.cartQtyFor(item.code);
                                  final max = provider.maxCartQtyFor(item);
                                  return ProductGridCard.product(
                                    item,
                                    onTap: () => AppNavigation.openProductDetails(context, product: item),
                                    isFav: _favorites.contains(item.code),
                                    onToggleFav: () => setState(() {
                                      if (!_favorites.remove(item.code)) _favorites.add(item.code);
                                    }),
                                    actionLabel: 'Add',
                                    onAction: () => _addToCart(item, provider, 1),
                                    cartQty: inCart,
                                    onDecrement: () => _setQty(item, provider, inCart - 1),
                                    onIncrement: max != null && inCart >= max ? null : () => _setQty(item, provider, inCart + 1),
                                    onQtyTap: () => _typeQty(item, provider),
                                  );
                                },
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
          ),
        ],
      ),
      bottomNavigationBar: AppBottomNav(
        currentIndex: 2,
        onTap: widget.onNavigate ?? (tab) => AppNavigation.toTab(context, tab),
      ),
    );
  }

  Widget _buildEmptyState(CatalogProvider provider, bool isTotalEmpty) {
    if (provider.status == LoadStatus.loading) {
      return Padding(
        padding: const EdgeInsets.all(16),
        child: SkeletonLoader.list(count: 6),
      );
    }

    if (isTotalEmpty) {
      return EmptyState(
        icon: Icons.inventory_2_outlined,
        title: 'No products loaded yet',
        subtitle: 'Tap below to reload products from the database',
        buttonLabel: 'Reload Products',
        onButtonPressed: () => provider.loadProducts(),
      );
    }

    return EmptyState(
      icon: Icons.search_off_rounded,
      title: 'No products found',
      subtitle: 'No products match your search or filter criteria.',
      buttonLabel: 'Reset Filters',
      onButtonPressed: () {
        _searchCtrl.clear();
        _onCategorySelected('All');
        setState(() {
          _searchQuery = '';
          _stockFilter = CatalogStockFilter.all;
          _sortOrder = CatalogSortOrder.none;
        });
      },
    );
  }
}

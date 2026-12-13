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
  String _selectedSubcategory = 'All';
  Set<String> _selectedCompanies = {};
  Set<String> _selectedModels = {};
  String _selectedBox = 'All';
  String _selectedRack = 'All';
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
      _selectedSubcategory = 'All';
      _selectedCompanies = {};
      _selectedModels = {};
    });
  }

  void _openFilterSheet(List<Product> allProducts) {
    final posProducts = allProducts.where((p) => p.isPosVisible).toList();
    final catFiltered = posProducts.where((p) {
      if (_selectedCategory == 'All' || _selectedCategory.isEmpty) return true;
      return p.category.toLowerCase() == _selectedCategory.toLowerCase();
    }).toList();

    final subcats = <String>{};
    final companies = <String>{};
    final models = <String>{};
    final boxes = <String>{};
    final racks = <String>{};

    for (final p in catFiltered) {
      if ((p.subcategory ?? '').trim().isNotEmpty) subcats.add(p.subcategory!.trim());
      if (_selectedSubcategory != 'All' && (p.subcategory ?? '').trim().toLowerCase() != _selectedSubcategory.toLowerCase()) {
        continue;
      }
      companies.addAll(p.companies);
      if ((p.boxNumber ?? '').trim().isNotEmpty) boxes.add(p.boxNumber!.trim());
      if ((p.rackNumber ?? '').trim().isNotEmpty) racks.add(p.rackNumber!.trim());
    }
    for (final p in catFiltered) {
      if (_selectedCompanies.isNotEmpty) {
        final hasComp = p.companies.any((c) => _selectedCompanies.contains(c));
        if (!hasComp) continue;
      }
      models.addAll(p.models);
    }

    final sortedSubs = subcats.toList()..sort();
    final sortedComps = companies.toList()..sort();
    final sortedModels = models.toList()..sort();
    final sortedBoxes = boxes.toList()..sort();
    final sortedRacks = racks.toList()..sort();

    CatalogFilterSheet.show(
      context,
      currentStockFilter: _stockFilter,
      currentSortOrder: _sortOrder,
      availableSubcategories: sortedSubs,
      selectedSubcategory: _selectedSubcategory,
      availableCompanies: sortedComps,
      selectedCompanies: _selectedCompanies,
      availableModels: sortedModels,
      selectedModels: _selectedModels,
      availableBoxes: sortedBoxes,
      selectedBox: _selectedBox,
      availableRacks: sortedRacks,
      selectedRack: _selectedRack,
      onStockFilterChanged: (filter) => setState(() => _stockFilter = filter),
      onSortOrderChanged: (sort) => setState(() => _sortOrder = sort),
      onSubcategoryChanged: (sub) => setState(() => _selectedSubcategory = sub),
      onCompaniesChanged: (comps) => setState(() => _selectedCompanies = comps),
      onModelsChanged: (mods) => setState(() => _selectedModels = mods),
      onBoxChanged: (b) => setState(() => _selectedBox = b),
      onRackChanged: (r) => setState(() => _selectedRack = r),
      onResetAll: () => setState(() {
        _selectedCategory = 'All';
        _selectedSubcategory = 'All';
        _selectedCompanies = {};
        _selectedModels = {};
        _selectedBox = 'All';
        _selectedRack = 'All';
        _stockFilter = CatalogStockFilter.all;
        _sortOrder = CatalogSortOrder.none;
      }),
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

    // Filter by search, category, subcategory, multi-select company & model, box & rack
    final query = _searchQuery;
    final cleanQuery = query.replaceAll(RegExp(r'[\s\-_]'), '');
    // Products set to "Marketplace only" or "Hidden" are not offered for billing.
    final filtered = allProducts.where((p) {
      if (!p.isPosVisible) return false;
      if (!_selectedCategory.startsWith('All') && _selectedCategory.isNotEmpty) {
        if (p.category.toLowerCase() != _selectedCategory.toLowerCase()) return false;
      }
      if (_selectedSubcategory != 'All' && _selectedSubcategory.isNotEmpty) {
        if ((p.subcategory ?? '').trim().toLowerCase() != _selectedSubcategory.toLowerCase()) return false;
      }
      if (_selectedCompanies.isNotEmpty) {
        final hasCompany = p.companies.any(
          (c) => _selectedCompanies.any((sel) => sel.toLowerCase() == c.toLowerCase()),
        );
        if (!hasCompany) return false;
      }
      if (_selectedModels.isNotEmpty) {
        final hasModel = p.models.any(
          (m) => _selectedModels.any((sel) => sel.toLowerCase() == m.toLowerCase()),
        );
        if (!hasModel) return false;
      }
      if (_selectedBox != 'All' && _selectedBox.isNotEmpty) {
        if ((p.boxNumber ?? '').trim().toLowerCase() != _selectedBox.toLowerCase()) return false;
      }
      if (_selectedRack != 'All' && _selectedRack.isNotEmpty) {
        if ((p.rackNumber ?? '').trim().toLowerCase() != _selectedRack.toLowerCase()) return false;
      }
      if (query.isNotEmpty) {
        final codeClean = p.code.toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');
        final descClean = p.desc.toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');
        final barcodeClean = (p.barcode ?? '').toLowerCase().replaceAll(RegExp(r'[\s\-_]'), '');

        final matches = p.matchesQuery(query) ||
            (cleanQuery.isNotEmpty && (codeClean.contains(cleanQuery) || descClean.contains(cleanQuery) || barcodeClean.contains(cleanQuery)));
        if (!matches) return false;
      }
      if (_stockFilter == CatalogStockFilter.inStock && p.stock <= 0) return false;
      if (_stockFilter == CatalogStockFilter.outOfStock && p.stock > 0) return false;
      return true;
    }).toList();

    if (_sortOrder == CatalogSortOrder.nameAsc) {
      filtered.sort((a, b) => a.desc.toLowerCase().compareTo(b.desc.toLowerCase()));
    } else if (_sortOrder == CatalogSortOrder.priceAsc) {
      filtered.sort((a, b) => provider.displayPriceFor(a).compareTo(provider.displayPriceFor(b)));
    } else if (_sortOrder == CatalogSortOrder.priceDesc) {
      filtered.sort((a, b) => provider.displayPriceFor(b).compareTo(provider.displayPriceFor(a)));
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
    final activeFilterCount = (_stockFilter != CatalogStockFilter.all ? 1 : 0) +
        (_sortOrder != CatalogSortOrder.none ? 1 : 0) +
        (_selectedSubcategory != 'All' ? 1 : 0) +
        (_selectedCompanies.isNotEmpty ? 1 : 0) +
        (_selectedModels.isNotEmpty ? 1 : 0) +
        (_selectedBox != 'All' ? 1 : 0) +
        (_selectedRack != 'All' ? 1 : 0);
    final filtersOn = activeFilterCount > 0;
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
                    hint: 'Search name, SKU, company, model, box, rack',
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
                  badge: activeFilterCount,
                  onTap: () => _openFilterSheet(allProducts),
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
          // Billing Rate Mode Toggle: Selling Price (Counter) vs Live Price (Online)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Container(
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: InkWell(
                      onTap: () => provider.setUseLivePrice(false),
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        decoration: BoxDecoration(
                          color: !provider.useLivePrice ? AppColors.brand600 : Colors.transparent,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Selling Price (Counter)',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: !provider.useLivePrice ? Colors.white : AppColors.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: () => provider.setUseLivePrice(true),
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        decoration: BoxDecoration(
                          color: provider.useLivePrice ? AppColors.brand600 : Colors.transparent,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Live Price (Online)',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: provider.useLivePrice ? Colors.white : AppColors.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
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
                                    priceOverride: provider.displayPriceFor(item),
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
          _selectedSubcategory = 'All';
          _selectedCompanies = {};
          _selectedModels = {};
          _selectedBox = 'All';
          _selectedRack = 'All';
          _stockFilter = CatalogStockFilter.all;
          _sortOrder = CatalogSortOrder.none;
        });
      },
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/utils/debouncer.dart';
import '../../../models/catalog_item.dart';
import '../../../models/product.dart';
import '../../../navigation/app_navigation.dart';
import '../../../providers/catalog_provider.dart';
import '../../../widgets/animated_feedback_dialog.dart';
import '../../../widgets/app_bottom_nav.dart';
import '../../../screens/edit_product_screen.dart';
import '../../../theme/app_theme.dart';
import '../widgets/charger_illustration.dart';
import '../widgets/inventory_spreadsheet_table.dart';
import '../widgets/show_in_picker.dart';
import '../../../widgets/product_grid_card.dart';
import '../../../widgets/offline_products_banner.dart';

class InventoryScreen extends StatefulWidget {
  final ValueChanged<int>? onNavigate;

  const InventoryScreen({super.key, this.onNavigate});

  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _qtyCtrl = TextEditingController(text: '1');
  final Debouncer _debouncer = Debouncer(delay: const Duration(milliseconds: 250));

  String _selectedCategory = 'All';
  int _selectedThumbnail = 0;
  /// Per-product favourites and "add to bill" quantities, keyed by product code.
  final Set<String> _favorites = {};
  final Map<String, int> _qty = {};
  bool _isTableView = false;
  String _searchQuery = '';

  List<CatalogItem> _catalog = [];

  /// Product codes whose "Show in" is being saved.
  final Set<String> _savingShowIn = {};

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

  List<CatalogItem> _productsToCatalog(List<dynamic> products) {
    if (products.isEmpty) return [];
    return products
        .map((p) => CatalogItem(
              sNo: p.sno,
              code: p.code,
              name: p.desc,
              specs: p.spec,
              stdPkg: p.pkg,
              qty: p.stock,
              price: p.purchase,
              margin: p.marginAmount.toStringAsFixed(2),
              slPrice: p.sellingPrice,
              category: p.category.toString().isNotEmpty ? p.category.toString() : 'General',
              brand: p.brand ?? 'ERD',
              unit: 'PCS',
              hsnSac: '8504',
              description: '${p.desc} (${p.spec}). High quality and durable components.',
              isActive: true,
              imageUrl: p.imageUrl ?? '',
            ))
        .toList();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _qtyCtrl.dispose();
    _debouncer.dispose();
    super.dispose();
  }

  List<CatalogItem> get _filteredCatalog {
    final query = _searchQuery;
    return _catalog.where((item) {
      if (query.isNotEmpty) {
        final matches = item.name.toLowerCase().contains(query) ||
            item.code.toLowerCase().contains(query) ||
            item.specs.toLowerCase().contains(query) ||
            item.category.toLowerCase().contains(query) ||
            item.brand.toLowerCase().contains(query);
        if (!matches) return false;
      }

      if (_selectedCategory.startsWith('All') || _selectedCategory.isEmpty) {
        return true;
      }
      return item.category.toLowerCase() == _selectedCategory.toLowerCase();
    }).toList();
  }

  void _onCategorySelected(String cat) {
    setState(() {
      _selectedCategory = cat;
      _selectedThumbnail = 0;
      _qtyCtrl.text = '1';
    });
  }

  /// Adds the chosen quantity of [item] to the current bill (POS Billing).
  void _addToBill(CatalogItem item) {
    final provider = context.read<CatalogProvider>();
    final qty = _qty[item.code] ?? 1;
    final matches = provider.products.where((p) => p.code == item.code);
    if (matches.isNotEmpty) {
      provider.addProductWithQty(matches.first, qty);
    } else {
      provider.addCatalogItemToCart(item, qty);
    }
    setState(() => _qty.remove(item.code));
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text('Added $qty × ${item.name} to the bill')));
  }

  /// Opens the "Show in" picker and saves the choice.
  Future<void> _changeShowIn(Product product) async {
    final picked = await pickShowIn(context, productName: product.desc, current: product.showIn);
    if (!mounted || picked == null || picked == product.showIn) return;
    setState(() => _savingShowIn.add(product.code));
    final error = await context.read<CatalogProvider>().setProductVisibility(product, picked);
    if (!mounted) return;
    setState(() => _savingShowIn.remove(product.code));
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(error ?? '${product.desc} — ${showInOptionFor(picked).label}'),
        backgroundColor: error == null ? null : AppColors.danger,
      ));
  }

  Future<void> _onEditProduct(CatalogItem item) async {
    final updated = await Navigator.push<CatalogItem>(
      context,
      MaterialPageRoute(
        builder: (_) => EditProductScreen(item: item),
      ),
    );
    if (!mounted || updated == null) return;
    setState(() {
      final itemIdx = _catalog.indexWhere((c) =>
          c.code == item.code || c.sNo == item.sNo);
      if (itemIdx != -1) {
        _catalog[itemIdx] = updated;
      }
    });
    AppToast.showSuccess(
      context,
      title: 'Product Updated',
      subtitle: '${updated.name} details saved.',
    );
  }

  void _showAddProductDialog() async {
    final newItem = await Navigator.push<CatalogItem>(
      context,
      MaterialPageRoute(
        builder: (_) => const EditProductScreen(isNew: true),
      ),
    );
    if (!mounted) return;
    if (newItem != null) {
      setState(() {
        _catalog.insert(0, newItem);
      });
      AppToast.showSuccess(
        context,
        title: 'Product Added',
        subtitle: '${newItem.name} added to catalog.',
      );
    }
  }

  /// The category chips shown on the page (real categories from the
  /// products), kept so the Filter sheet offers the same ones.
  List<String> _categories = const [];

  void _openFilterSheet() {
    final categories = _categories;

    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Filter Products',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
                  IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () => Navigator.pop(ctx)),
                ],
              ),
              const SizedBox(height: 12),
              const Text('Select Category',
                  style: TextStyle(
                      fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF64748B))),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: categories.map((cat) {
                  final isSelected = _selectedCategory == cat;
                  return ChoiceChip(
                    label: Text(cat),
                    selected: isSelected,
                    selectedColor: const Color(0xFF2563EB),
                    labelStyle: TextStyle(
                      color: isSelected ? Colors.white : const Color(0xFF1E293B),
                      fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                      fontSize: 12,
                    ),
                    onSelected: (_) {
                      setSheetState(() {});
                      _onCategorySelected(cat);
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                height: 44,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Apply Filter',
                      style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _openBarcodeDialog() {
    _searchCtrl.clear();
    setState(() => _searchQuery = '');
  }

  void _openFullscreenImage(CatalogItem item) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.all(16),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
          ),
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    item.name,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                height: 240,
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Center(
                  child: ChargerIllustration(
                    thumbnailIndex: _selectedThumbnail,
                    isLarge: true,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    return EmptyState(
      icon: Icons.search_off_rounded,
      title: 'No products match your search or filter.',
      subtitle: 'Try adjusting your search query or selected category.',
      buttonLabel: 'Reset Filters',
      onButtonPressed: () {
        _searchCtrl.clear();
        _onCategorySelected('All (${_catalog.length})');
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final catalogProvider = context.watch<CatalogProvider>();
    final liveProducts = catalogProvider.products;

    if (liveProducts.isNotEmpty) {
      _catalog = _productsToCatalog(liveProducts);
    }

    final filtered = _filteredCatalog;
    final productByCode = {for (final p in liveProducts) p.code: p};
    final totalItems = filtered.length;
    final totalCount = liveProducts.length;
    final lowStockCount = liveProducts.where((p) => p.stock > 0 && p.stock <= 5).length;
    final outOfStockCount = liveProducts.where((p) => p.stock <= 0).length;

    final dynamicCategories = <String>['All (${_catalog.length})'];
    for (final c in catalogProvider.categories) {
      if (c.isNotEmpty && !dynamicCategories.contains(c)) {
        dynamicCategories.add(c);
      }
    }
    final categories = dynamicCategories;
    _categories = categories;
    // "All (n)" changes as products load; keep the selection on "All".
    if (_selectedCategory.startsWith('All') && _selectedCategory != categories.first) {
      _selectedCategory = categories.first;
    }

    // White status-bar icons on the dark blue header.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            // 1. TOP HEADER & APPBAR
            Container(
              color: const Color(0xFF0F2756),
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 12),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          IconButton(
                            icon: const Icon(Icons.arrow_back, color: Colors.white, size: 24),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                            onPressed: () {
                              if (widget.onNavigate != null) {
                                widget.onNavigate!(0);
                              } else if (Navigator.of(context).canPop()) {
                                Navigator.of(context).pop();
                              }
                            },
                          ),
                          Container(
                            width: 32,
                            height: 32,
                            decoration: BoxDecoration(
                              color: const Color(0xFF1E3A8A),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Icon(Icons.inventory_2_outlined,
                                color: Colors.white, size: 19),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Text(
                                  'Product Catalog',
                                  style: TextStyle(
                                    fontSize: 16.5,
                                    fontWeight: FontWeight.w800,
                                    color: Colors.white,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Text(
                                  '$totalItems Products Available',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: Colors.white70,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ),
                          ),

                          // + Add Product Pill Button
                          InkWell(
                            onTap: _showAddProductDialog,
                            borderRadius: BorderRadius.circular(18),
                            child: Container(
                              height: 32,
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.add, size: 16, color: Color(0xFF2563EB)),
                                  SizedBox(width: 4),
                                  Text(
                                    'Add Product',
                                    style: TextStyle(
                                      color: Color(0xFF2563EB),
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),

                      // Search & Filter Row
                      Row(
                        children: [
                          Expanded(
                            child: Container(
                              height: 38,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                children: [
                                  const Padding(
                                    padding: EdgeInsets.symmetric(horizontal: 9),
                                    child: Icon(Icons.search,
                                        size: 18, color: Color(0xFF64748B)),
                                  ),
                                  Expanded(
                                    child: TextField(
                                      controller: _searchCtrl,
                                      onChanged: (v) {
                                        _debouncer.run(() {
                                          if (mounted) {
                                            setState(() {
                                              _searchQuery = v.trim().toLowerCase();
                                            });
                                          }
                                        });
                                      },
                                      textInputAction: TextInputAction.search,
                                      cursorColor: const Color(0xFF2563EB),
                                      style: const TextStyle(
                                          fontSize: 12.5, color: Color(0xFF0F172A)),
                                      // Ignore the app theme's filled/bordered
                                      // style (dark fill in dark mode) — this
                                      // box is always white.
                                      decoration: const InputDecoration(
                                        hintText: 'Search product name, code or barcode...',
                                        hintStyle:
                                            TextStyle(fontSize: 11.5, color: Color(0xFF94A3B8)),
                                        filled: false,
                                        border: InputBorder.none,
                                        enabledBorder: InputBorder.none,
                                        focusedBorder: InputBorder.none,
                                        disabledBorder: InputBorder.none,
                                        isDense: true,
                                        contentPadding: EdgeInsets.symmetric(vertical: 8),
                                      ),
                                    ),
                                  ),
                                  InkWell(
                                    onTap: _openBarcodeDialog,
                                    child: const Padding(
                                      padding: EdgeInsets.symmetric(horizontal: 10),
                                      child: Icon(Icons.qr_code_scanner,
                                          size: 18, color: Color(0xFF2563EB)),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          InkWell(
                            onTap: _openFilterSheet,
                            borderRadius: BorderRadius.circular(8),
                            child: Container(
                              height: 38,
                              padding: const EdgeInsets.symmetric(horizontal: 12),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Row(
                                children: [
                                  Icon(Icons.filter_alt_outlined,
                                      size: 17, color: Color(0xFF2563EB)),
                                  SizedBox(width: 4),
                                  Text(
                                    'Filter',
                                    style: TextStyle(
                                      color: Color(0xFF2563EB),
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),

            // 2. HORIZONTAL CATEGORY CHIPS
            Container(
              color: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: categories.map((cat) {
                    final isSelected = _selectedCategory == cat;
                    return Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: InkWell(
                        onTap: () => _onCategorySelected(cat),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 6),
                          decoration: BoxDecoration(
                            color: isSelected ? AppColors.blue50 : Colors.white,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: isSelected
                                  ? AppColors.blue600
                                  : AppColors.border,
                              width: isSelected ? 1.4 : 1,
                            ),
                          ),
                          child: Text(
                            cat,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight:
                                  isSelected ? FontWeight.w800 : FontWeight.w500,
                              color: isSelected
                                  ? AppColors.navy900
                                  : AppColors.textSecondary,
                            ),
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),
            const Divider(height: 1, color: AppColors.border),

            // Stock Metrics Strip (Total Items • Low Stock • Out of Stock)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              color: Colors.white,
              child: Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.blue50,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppColors.blue100),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Total Items', style: TextStyle(fontSize: 10.5, color: AppColors.textSecondary, fontWeight: FontWeight.w600)),
                          const SizedBox(height: 2),
                          Text('$totalCount', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.navy900)),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.warningBg,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFFDE68A)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Low Stock', style: TextStyle(fontSize: 10.5, color: AppColors.warning, fontWeight: FontWeight.w600)),
                          const SizedBox(height: 2),
                          Text('$lowStockCount', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.warning)),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.dangerBg,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFFECACA)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Out of Stock', style: TextStyle(fontSize: 10.5, color: AppColors.danger, fontWeight: FontWeight.w600)),
                          const SizedBox(height: 2),
                          Text('$outOfStockCount', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.danger)),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1, color: AppColors.border),
            if (catalogProvider.productsOffline && liveProducts.isNotEmpty)
              const OfflineProductsBanner(),

            // 3. MAIN BODY (CARD VIEW OR TABLE VIEW)
            Expanded(
              child: _isTableView
                  ? InventorySpreadsheetTable(
                      items: filtered,
                      onSelectIndex: (i) {
                        setState(() {
                          _isTableView = false;
                        });
                      },
                    )
                  : (totalItems == 0
                      ? FillScrollArea(child: _buildEmptyState())
                      : LayoutBuilder(
                          builder: (ctx, box) => GridView.builder(
                            padding: const EdgeInsets.fromLTRB(12, 10, 12, 80),
                            gridDelegate: productGridDelegate(box.maxWidth, padding: 24),
                            itemCount: totalItems,
                            itemBuilder: (ctx, idx) {
                              final item = filtered[idx];
                              final product = productByCode[item.code];
                              return ProductGridCard(
                                topLeft: product == null || product.id == null
                                    ? null
                                    : ShowInBadge(
                                        value: product.showIn,
                                        saving: _savingShowIn.contains(product.code),
                                        onTap: () => _changeShowIn(product),
                                      ),
                                name: item.name,
                                spec: ProductGridCard.specLine([item.specs, item.code, item.category]),
                                imageUrl: item.imageUrl,
                                price: item.slPrice,
                                stock: item.qty,
                                onTap: () => _openFullscreenImage(item),
                                isFav: _favorites.contains(item.code),
                                onToggleFav: () => setState(() {
                                  if (!_favorites.remove(item.code)) _favorites.add(item.code);
                                }),
                                actionLabel: 'Edit',
                                actionIcon: Icons.edit_outlined,
                                onAction: () => _onEditProduct(item),
                                secondaryIcon: Icons.add_shopping_cart_rounded,
                                secondaryTooltip: 'Add to bill',
                                onSecondary: () => _addToBill(item),
                              );
                            },
                          ),
                        )),
            ),
          ],
        ),
      ),
      bottomNavigationBar: AppBottomNav(
        currentIndex: -1,
        onTap: widget.onNavigate ?? (tab) => AppNavigation.toTab(context, tab),
      ),
    ),
    );
  }
}

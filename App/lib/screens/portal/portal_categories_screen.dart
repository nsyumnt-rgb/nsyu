import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import 'portal_cart_screen.dart';
import 'portal_catalog_screen.dart';
import 'portal_shop_picker_screen.dart';

/// Screen 4: Categories hub with Admin-managed images, Subcategory expansion,
/// and seamless transition into Product Catalogue (including pending search/filter
/// triggered from Home search or horizontal rails).
class PortalCategoriesScreen extends StatefulWidget {
  const PortalCategoriesScreen({super.key});

  @override
  State<PortalCategoriesScreen> createState() => _PortalCategoriesScreenState();
}

class _PortalCategoriesScreenState extends State<PortalCategoriesScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  final TextEditingController _searchCtrl = TextEditingController();
  List<Map<String, dynamic>> _categories = [];
  bool _loading = true;
  int? _expandedId;

  @override
  void initState() {
    super.initState();
    _loadCategories();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    setState(() => _loading = true);
    try {
      final list = await _service.getCategories();
      if (mounted) setState(() => _categories = list);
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

  void _openCatalog({int? categoryId, int? subcategoryId, String? search, String? sort}) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PortalCatalogScreen(
          initialCategoryId: categoryId,
          initialSubcategoryId: subcategoryId,
          initialSearch: search,
          initialSort: sort,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final shopName = (portal.customer?['shop'] is Map
            ? portal.customer!['shop']['name']?.toString()
            : portal.customer?['shopName']?.toString()) ??
        'NSYU Store';
    final cartCount = portal.cartItemCount;

    // Handle deep link requests from Home (search bar, category chip, or rail CTA)
    if (portal.pendingCategoryId != null ||
        portal.pendingSubcategoryId != null ||
        (portal.pendingSearchQuery?.isNotEmpty ?? false) ||
        (portal.pendingSort?.isNotEmpty ?? false)) {
      final catId = portal.pendingCategoryId;
      final subId = portal.pendingSubcategoryId;
      final q = portal.pendingSearchQuery;
      final sort = portal.pendingSort;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        portal.clearPendingCatalogFilter();
        _openCatalog(categoryId: catId, subcategoryId: subId, search: q, sort: sort);
      });
    }

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        titleSpacing: 16,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Shop by Category', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
            InkWell(
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalShopPickerScreen()))
                  .then((switched) {
                if (switched == true && mounted) _loadCategories();
              }),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.storefront_outlined, size: 12, color: AppColors.brand100),
                  const SizedBox(width: 4),
                  Text(shopName, style: const TextStyle(color: AppColors.brand100, fontSize: 11.5)),
                  const Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: AppColors.brand100),
                ],
              ),
            ),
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
      body: Column(
        children: [
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (val) => _openCatalog(search: val.trim()),
                    decoration: InputDecoration(
                      hintText: 'Search product, brand or model...',
                      prefixIcon: const Icon(Icons.search_rounded, size: 20),
                      suffixIcon: IconButton(
                        icon: const Icon(Icons.arrow_forward_rounded, size: 18, color: AppColors.brand600),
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
                const SizedBox(width: 8),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.brand600,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () => _openCatalog(),
                  child: const Text('All Items', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
          const Divider(height: 1, color: AppColors.border),
          Expanded(
            child: _loading
                ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 6))
                : _categories.isEmpty
                    ? Center(
                        child: EmptyState(
                          icon: Icons.category_outlined,
                          title: 'No Categories Yet',
                          subtitle: 'Browse all active items in the shop catalog.',
                          buttonLabel: 'Browse Products',
                          onButtonPressed: () => _openCatalog(),
                        ),
                      )
                    : RefreshIndicator(
                        color: AppColors.brand600,
                        onRefresh: _loadCategories,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(14),
                          itemCount: _categories.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (_, idx) {
                            final cat = _categories[idx];
                            final id = parseInt(cat['id']);
                            final name = cat['name']?.toString() ?? 'Category';
                            final count = parseInt(cat['productCount']);
                            final img = _resolveUrl(cat['imageUrl']?.toString());
                            final subcats = (cat['subcategories'] as List?)?.cast<Map<String, dynamic>>() ?? [];
                            final expanded = _expandedId == id;

                            return AppCard(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  InkWell(
                                    borderRadius: BorderRadius.circular(10),
                                    onTap: () => _openCatalog(categoryId: id),
                                    child: Row(
                                      children: [
                                        Container(
                                          width: 56,
                                          height: 56,
                                          decoration: BoxDecoration(
                                            color: AppColors.brand50,
                                            borderRadius: BorderRadius.circular(12),
                                            border: Border.all(color: AppColors.brand100),
                                          ),
                                          clipBehavior: Clip.antiAlias,
                                          child: img != null
                                              ? Image.network(img, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.category_rounded, color: AppColors.brand700))
                                              : const Icon(Icons.category_rounded, color: AppColors.brand700, size: 26),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(name, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.forest)),
                                              const SizedBox(height: 3),
                                              Text(
                                                '$count ${count == 1 ? 'product' : 'products'}${subcats.isNotEmpty ? ' · ${subcats.length} subcategories' : ''}',
                                                style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                                              ),
                                            ],
                                          ),
                                        ),
                                        if (subcats.isNotEmpty)
                                          IconButton(
                                            icon: Icon(
                                              expanded ? Icons.keyboard_arrow_up_rounded : Icons.keyboard_arrow_down_rounded,
                                              color: AppColors.navy900,
                                            ),
                                            tooltip: expanded ? 'Hide subcategories' : 'Show subcategories',
                                            onPressed: () => setState(() => _expandedId = expanded ? null : id),
                                          ),
                                        const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                                      ],
                                    ),
                                  ),
                                  if (subcats.isNotEmpty && (expanded || idx < 3)) ...[
                                    const Divider(height: 16),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: subcats.map((sub) {
                                        final subId = parseInt(sub['id']);
                                        final subName = sub['name']?.toString() ?? 'Subcategory';
                                        final subCount = parseInt(sub['productCount']);
                                        return ActionChip(
                                          backgroundColor: AppColors.bg,
                                          side: const BorderSide(color: AppColors.border),
                                          label: Text(
                                            subCount > 0 ? '$subName ($subCount)' : subName,
                                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.navy900),
                                          ),
                                          onPressed: () => _openCatalog(categoryId: id, subcategoryId: subId),
                                        );
                                      }).toList(),
                                    ),
                                  ],
                                ],
                              ),
                            );
                          },
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}

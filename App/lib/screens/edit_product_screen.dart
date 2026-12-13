import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../models/catalog_item.dart';
import '../providers/catalog_provider.dart';
import '../services/business_service.dart';
import '../services/supabase_service.dart';
import '../theme/app_theme.dart';
import '../widgets/animated_feedback_dialog.dart';
import '../widgets/photo_picker.dart';

/// Edit Product & Product Details Screen matching Reference Image 11
/// Features 1:1 layout with:
/// - Exact Forest Green Header (#006837) with back arrow, 3D cube icon, and two-line title
/// - Side-by-side Top Section: Image container with camera button overlay & Active toggle,
///   Image URL with clear button, Product Code *, Product Name *
/// - Short Description & Full Description multi-line inputs
/// - Category, Brand, Unit, HSN/SAC 2x2 dropdown selectors
/// - Stock / Packaging Mint Green Container (#F0FDF4) with Weight Sack & Stacked Cubes icons
/// - Pricing 3-Column Row: Price (Incl. GST) *, Margin (%) *, SLPrice (Incl. GST) * with auto-calculation
/// - Outlined Cancel & Solid Forest Green Save action buttons
class EditProductScreen extends StatefulWidget {
  final CatalogItem? item;
  final bool isNew;

  const EditProductScreen({
    super.key,
    this.item,
    this.isNew = false,
  });

  @override
  State<EditProductScreen> createState() => _EditProductScreenState();
}

class _EditProductScreenState extends State<EditProductScreen> {
  late final TextEditingController _imageUrlCtrl;
  late final TextEditingController _codeCtrl;
  late final TextEditingController _nameCtrl;
  late final TextEditingController _shortDescCtrl;
  late final TextEditingController _fullDescCtrl;
  late final TextEditingController _companyCtrl;
  late final TextEditingController _modelCtrl;
  late final TextEditingController _boxCtrl;
  late final TextEditingController _rackCtrl;
  late final TextEditingController _stdPkgCtrl;
  late final TextEditingController _qtyCtrl;
  late final TextEditingController _priceCtrl;
  late final TextEditingController _marginCtrl;
  late final TextEditingController _slPriceCtrl;
  late final TextEditingController _livePriceCtrl;

  late bool _isActive;
  late String _category;
  int? _categoryId;
  int? _subcategoryId;
  String _subcategory = '';
  late String _unit;
  late String _hsnSac;
  late String _visibility;

  List<Map<String, dynamic>> _apiCategories = [];

  bool _isAutoCalculating = false;

  final List<String> _fallbackCategories = [
    'Mobile Accessories',
    'Chargers',
    'Cables',
    'Stationery',
    'Earphones',
    'Others',
  ];

  final List<String> _units = [
    'PCS',
    'BOX',
    'SET',
    'KG',
    'MTR',
  ];

  final List<String> _hsnCodes = [
    '8504',
    '8517',
    '8518',
    '8544',
    '9023',
    '8471',
  ];

  static const _visibilityLabels = <String, String>{
    'both': 'BOTH (POS + Marketplace)',
    'pos': 'POS Only',
    'marketplace': 'Marketplace Only',
    'hidden': 'HIDE',
  };

  @override
  void initState() {
    super.initState();
    final it = widget.item;

    _imageUrlCtrl = TextEditingController(text: it?.imageUrl ?? '');
    _codeCtrl = TextEditingController(text: it?.code ?? '');
    _nameCtrl = TextEditingController(text: it?.name ?? '');
    _shortDescCtrl = TextEditingController(text: it?.specs ?? '');
    _fullDescCtrl = TextEditingController(text: it?.description ?? '');
    _companyCtrl = TextEditingController(text: it?.brand ?? '');
    _modelCtrl = TextEditingController(text: it?.model ?? '');
    _boxCtrl = TextEditingController(text: it?.boxNumber ?? '');
    _rackCtrl = TextEditingController(text: it?.rackNumber ?? '');
    _stdPkgCtrl = TextEditingController(text: '${it?.stdPkg ?? 1}');
    _qtyCtrl = TextEditingController(text: '${it?.qty ?? 0}');
    _priceCtrl = TextEditingController(text: it != null ? it.price.toStringAsFixed(2) : '');
    _marginCtrl = TextEditingController(text: it != null && it.margin.isNotEmpty ? it.margin : '0.00');
    _slPriceCtrl = TextEditingController(text: it != null ? it.slPrice.toStringAsFixed(2) : '');
    _livePriceCtrl = TextEditingController(
      text: it?.livePrice != null ? it!.livePrice!.toStringAsFixed(2) : '',
    );

    _isActive = it?.isActive ?? true;
    _category = (it?.category.trim().isNotEmpty ?? false) ? it!.category : 'Mobile Accessories';
    _categoryId = it?.categoryId;
    _subcategoryId = it?.subcategoryId;
    _subcategory = it?.subcategory ?? '';
    _unit = _units.contains(it?.unit) ? it!.unit : 'PCS';
    _hsnSac = _hsnCodes.contains(it?.hsnSac) ? it!.hsnSac : '8504';
    _visibility = _visibilityLabels.containsKey(it?.visibility) ? it!.visibility : 'both';

    _priceCtrl.addListener(_onPriceOrMarginChanged);
    _marginCtrl.addListener(_onPriceOrMarginChanged);
    _loadApiCategories();
  }

  Future<void> _loadApiCategories() async {
    try {
      final cats = await BusinessService().categories();
      if (!mounted) return;
      setState(() {
        _apiCategories = cats;
        if (_categoryId != null) {
          final match = cats.cast<Map<String, dynamic>?>().firstWhere(
                (c) => (c?['id'] as num?)?.toInt() == _categoryId,
                orElse: () => null,
              );
          if (match != null) {
            _category = match['name']?.toString() ?? _category;
          }
        } else {
          final byName = cats.cast<Map<String, dynamic>?>().firstWhere(
                (c) => (c?['name']?.toString().toLowerCase() ?? '') == _category.toLowerCase(),
                orElse: () => null,
              );
          if (byName != null) {
            _categoryId = (byName['id'] as num?)?.toInt();
          }
        }
      });
    } catch (_) {}
  }

  List<Map<String, dynamic>> get _availableSubcategories {
    if (_categoryId == null) return const [];
    final cat = _apiCategories.cast<Map<String, dynamic>?>().firstWhere(
          (c) => (c?['id'] as num?)?.toInt() == _categoryId,
          orElse: () => null,
        );
    final subs = cat?['subcategories'];
    if (subs is! List) return const [];
    return subs.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  @override
  void dispose() {
    _imageUrlCtrl.dispose();
    _codeCtrl.dispose();
    _nameCtrl.dispose();
    _shortDescCtrl.dispose();
    _fullDescCtrl.dispose();
    _companyCtrl.dispose();
    _modelCtrl.dispose();
    _boxCtrl.dispose();
    _rackCtrl.dispose();
    _stdPkgCtrl.dispose();
    _qtyCtrl.dispose();
    _priceCtrl.dispose();
    _marginCtrl.dispose();
    _slPriceCtrl.dispose();
    _livePriceCtrl.dispose();
    super.dispose();
  }

  void _onPriceOrMarginChanged() {
    if (_isAutoCalculating) return;
    _isAutoCalculating = true;

    final p = double.tryParse(_priceCtrl.text.trim()) ?? 0.0;
    final m = double.tryParse(_marginCtrl.text.trim()) ?? 0.0;
    final sl = p + m;

    _slPriceCtrl.text = sl.toStringAsFixed(2);
    _isAutoCalculating = false;
  }

  void _onSellingPriceChanged(String val) {
    if (_isAutoCalculating) return;
    _isAutoCalculating = true;
    final p = double.tryParse(_priceCtrl.text.trim()) ?? 0.0;
    final sl = double.tryParse(val.trim()) ?? 0.0;
    final m = sl - p;
    _marginCtrl.text = m.toStringAsFixed(2);
    _isAutoCalculating = false;
  }

  bool _isSaving = false;

  /// Photo chosen from the camera or gallery; uploaded when the product is saved.
  XFile? _pickedPhoto;

  Future<void> _choosePhoto() async {
    final photo = await pickPhoto(context, title: 'Product photo');
    if (photo != null && mounted) setState(() => _pickedPhoto = photo);
  }

  bool _removingPhoto = false;

  bool get _hasPhoto => _pickedPhoto != null || _imageUrlCtrl.text.trim().startsWith('http');

  /// Removes a wrong photo: a just-picked one is simply dropped; a saved one is
  /// deleted from the product after a confirmation.
  Future<void> _removePhoto() async {
    if (_pickedPhoto != null) {
      setState(() => _pickedPhoto = null);
      return;
    }
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove photo?'),
        content: const Text('This photo will be removed from the product.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final catalog = context.read<CatalogProvider>();
    final code = widget.item?.code ?? _codeCtrl.text.trim();
    final match = catalog.products.where((p) => p.code == code);
    final productId = match.isNotEmpty ? match.first.id : null;
    if (productId == null) {
      showAppSnackBar(context, 'Save the product first', isError: true);
      return;
    }
    setState(() => _removingPhoto = true);
    try {
      final next = await SupabaseService().removeProductPhoto(productId, currentUrl: _imageUrlCtrl.text.trim());
      if (!mounted) return;
      setState(() {
        _imageUrlCtrl.text = next ?? '';
        _removingPhoto = false;
      });
      catalog.loadProducts();
      showAppSnackBar(context, next == null ? 'Photo removed' : 'Photo removed. Next photo is now the cover.');
    } catch (e) {
      if (!mounted) return;
      setState(() => _removingPhoto = false);
      showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  Future<void> _onSave() async {
    final code = _codeCtrl.text.trim();
    final name = _nameCtrl.text.trim();

    if (code.isEmpty || name.isEmpty) {
      showAppSnackBar(context, 'Please enter SKU / Code and Product Name', isError: true);
      return;
    }

    final price = double.tryParse(_priceCtrl.text.trim()) ?? 0.0;
    if (price < 0 || _priceCtrl.text.trim().isEmpty) {
      showAppSnackBar(context, 'Please enter a valid Purchase Price', isError: true);
      return;
    }

    final marginVal = double.tryParse(_marginCtrl.text.trim()) ?? 0.0;
    final parsedSl = double.tryParse(_slPriceCtrl.text.trim());
    final slPrice = parsedSl ?? (price + marginVal);
    final margin = (slPrice - price).toStringAsFixed(2);
    final livePriceText = _livePriceCtrl.text.trim();
    final livePrice = livePriceText.isNotEmpty ? double.tryParse(livePriceText) : null;
    final stdPkg = int.tryParse(_stdPkgCtrl.text.trim()) ?? 1;
    final qty = int.tryParse(_qtyCtrl.text.trim()) ?? 0;
    final company = _companyCtrl.text.trim();
    final model = _modelCtrl.text.trim();
    final boxNumber = _boxCtrl.text.trim();
    final rackNumber = _rackCtrl.text.trim();

    setState(() => _isSaving = true);

    try {
      final supabaseService = SupabaseService();
      int? newProductId;
      if (widget.isNew) {
        newProductId = await supabaseService.addProduct(
          code: code,
          desc: name,
          spec: _shortDescCtrl.text.trim().isNotEmpty ? _shortDescCtrl.text.trim() : _fullDescCtrl.text.trim(),
          category: _category,
          categoryId: _categoryId,
          subcategoryId: _subcategoryId,
          brand: company.isNotEmpty ? company : null,
          model: model.isNotEmpty ? model : null,
          boxNumber: boxNumber.isNotEmpty ? boxNumber : null,
          rackNumber: rackNumber.isNotEmpty ? rackNumber : null,
          visibility: _visibility,
          unit: _unit,
          pkg: stdPkg,
          purchase: price,
          marginPrice: slPrice - price,
          sellingPrice: slPrice,
          livePrice: livePrice,
          stock: qty,
        );
      } else {
        await supabaseService.updateProductDetails(
          productCode: widget.item?.code ?? code,
          productId: widget.item?.id,
          newCode: code,
          name: name,
          description: _shortDescCtrl.text.trim().isNotEmpty ? _shortDescCtrl.text.trim() : _fullDescCtrl.text.trim(),
          category: _category,
          categoryId: _categoryId,
          subcategoryId: _subcategoryId,
          clearSubcategory: _subcategoryId == null,
          brand: company,
          model: model,
          boxNumber: boxNumber,
          rackNumber: rackNumber,
          unit: _unit,
          purchasePrice: price,
          sellingPrice: slPrice,
          livePrice: livePrice,
          clearLivePrice: livePriceText.isEmpty,
          visibility: _visibility,
          stock: qty,
        );
      }

      final updated = CatalogItem(
        sNo: widget.item?.sNo ?? 1,
        id: newProductId ?? widget.item?.id,
        code: code,
        name: name,
        specs: _shortDescCtrl.text.trim(),
        stdPkg: stdPkg,
        qty: qty,
        price: price,
        margin: margin,
        slPrice: slPrice,
        livePrice: livePrice,
        category: _category,
        categoryId: _categoryId,
        subcategoryId: _subcategoryId,
        subcategory: _subcategory,
        brand: company,
        model: model,
        boxNumber: boxNumber,
        rackNumber: rackNumber,
        unit: _unit,
        hsnSac: _hsnSac,
        description: _fullDescCtrl.text.trim(),
        imageUrl: _imageUrlCtrl.text.trim(),
        visibility: _visibility,
        isActive: _isActive,
      );

      String? photoError;
      if (_pickedPhoto != null && mounted) {
        final catalog = context.read<CatalogProvider>();
        final existing = catalog.products.where((p) => p.code == (widget.item?.code ?? code));
        final productId = newProductId ?? widget.item?.id ?? (existing.isNotEmpty ? existing.first.id : null);
        try {
          if (productId == null) throw Exception('Product not found');
          await supabaseService.uploadProductPhoto(productId, _pickedPhoto!.path);
        } catch (e) {
          photoError = e.toString().replaceFirst('Exception: ', '');
        }
      }

      if (!mounted) return;
      if (photoError != null) {
        showAppSnackBar(context, 'Product saved, but the photo did not upload: $photoError', isError: true);
      }
      context.read<CatalogProvider>().loadProducts();
      AppToast.showSuccess(
        context,
        title: widget.isNew ? 'Product Added' : 'Product Updated',
        subtitle: '$name saved to database successfully.',
      );
      Navigator.pop(context, updated);
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSaving = false);
      showAppSnackBar(context, 'Failed to save product: $e', isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF006837), // Forest green base header
      body: SafeArea(
        child: Column(
          children: [
            // ── Top Header matching Reference Image 11 ──
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              color: const Color(0xFF006837),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.arrow_back, color: Colors.white, size: 24),
                    onPressed: () => Navigator.pop(context),
                  ),
                  const SizedBox(width: 4),
                  const _HeaderIsometricCube(size: 26, color: Colors.white),
                  const SizedBox(width: 12),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        widget.isNew ? 'Add Product' : 'Edit Product',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 17.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.2,
                        ),
                      ),
                      const SizedBox(height: 1),
                      const Text(
                        'Product Details',
                        style: TextStyle(
                          color: Color(0xFFD1FAE5),
                          fontSize: 12.5,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // ── Main White Form Container matching Reference Image 11 ──
            Expanded(
              child: Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
                ),
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(16, 18, 16, 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // 1. Top Section: Left Image Box & Right Fields (Image URL, Code, Name)
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Left: Product Image with Camera overlay
                          Column(
                            children: [
                              _buildImageBox(),
                              if (_hasPhoto)
                                TextButton.icon(
                                  onPressed: _removingPhoto ? null : _removePhoto,
                                  icon: _removingPhoto
                                      ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                                      : const Icon(Icons.delete_outline_rounded, size: 16, color: AppColors.danger),
                                  label: const Text('Remove photo',
                                      style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.danger)),
                                  style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 6)),
                                ),
                            ],
                          ),
                          const SizedBox(width: 14),

                          // Right Column: Active toggle, Image URL, Code, Name
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [

                                // Image URL Field
                                _buildFieldLabel('Image URL'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _imageUrlCtrl,
                                    style: const TextStyle(fontSize: 12.5, color: Color(0xFF0F172A)),
                                    decoration: InputDecoration(
                                      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                      border: OutlineInputBorder(
                                        borderRadius: BorderRadius.circular(8),
                                        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                      ),
                                      enabledBorder: OutlineInputBorder(
                                        borderRadius: BorderRadius.circular(8),
                                        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                      ),
                                      focusedBorder: OutlineInputBorder(
                                        borderRadius: BorderRadius.circular(8),
                                        borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
                                      ),
                                      suffixIcon: GestureDetector(
                                        onTap: () => _imageUrlCtrl.clear(),
                                        child: const Icon(Icons.cancel, color: Color(0xFF94A3B8), size: 17),
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 2),
                                const Text(
                                  'Enter image URL (JPG, PNG)',
                                  style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                                ),
                                const SizedBox(height: 10),

                                // Product Code *
                                _buildFieldLabel('Product Code', isRequired: true),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _codeCtrl,
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(),
                                  ),
                                ),
                                const SizedBox(height: 10),

                                // Product Name *
                                _buildFieldLabel('Product Name', isRequired: true),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _nameCtrl,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),

                      // 2. Short Description
                      _buildFieldLabel('Short Description'),
                      const SizedBox(height: 4),
                      SizedBox(
                        height: 38,
                        child: TextField(
                          controller: _shortDescCtrl,
                          style: const TextStyle(fontSize: 12.5, color: Color(0xFF0F172A)),
                          decoration: _inputDecoration(),
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 3. Full Description
                      _buildFieldLabel('Full Description'),
                      const SizedBox(height: 4),
                      TextField(
                        controller: _fullDescCtrl,
                        maxLines: 3,
                        style: const TextStyle(fontSize: 12.5, color: Color(0xFF0F172A), height: 1.35),
                        decoration: InputDecoration(
                          contentPadding: const EdgeInsets.all(10),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                            borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                            borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                            borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 4. Category, Subcategory, Company, Model, Box, Rack, Show, Unit
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Category'),
                                const SizedBox(height: 4),
                                _buildCategoryDropdown(),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Subcategory'),
                                const SizedBox(height: 4),
                                _buildSubcategoryDropdown(),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Company (Brand)'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _companyCtrl,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(hint: 'e.g. Oppo, Vivo'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Model'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _modelCtrl,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(hint: 'e.g. A15, Y21'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Box'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _boxCtrl,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(hint: 'e.g. 01 or B266'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Rack'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _rackCtrl,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                                    decoration: _inputDecoration(hint: 'e.g. 01 or R267'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Show (Visibility)'),
                                const SizedBox(height: 4),
                                _buildDropdown<String>(
                                  value: _visibility,
                                  items: _visibilityLabels.keys.toList(),
                                  labelBuilder: (k) => _visibilityLabels[k] ?? k,
                                  onChanged: (v) {
                                    if (v != null) setState(() => _visibility = v);
                                  },
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Unit', isRequired: true),
                                const SizedBox(height: 4),
                                _buildDropdown<String>(
                                  value: _unit,
                                  items: _units,
                                  onChanged: (v) {
                                    if (v != null) setState(() => _unit = v);
                                  },
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),

                      // 5. Stock / Packaging Mint Green Container (#F0FDF4)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF0FDF4),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFDCFCE7)),
                        ),
                        child: Row(
                          children: [
                            // Left: STD. P KG.
                            Expanded(
                              child: Row(
                                children: [
                                  const _WeightSackIcon(size: 32, color: Color(0xFF334155)),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        const Text(
                                          'STD. P KG.',
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.bold,
                                            color: Color(0xFF475569),
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        SizedBox(
                                          height: 34,
                                          child: TextField(
                                            controller: _stdPkgCtrl,
                                            keyboardType: TextInputType.number,
                                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                            decoration: InputDecoration(
                                              filled: true,
                                              fillColor: Colors.white,
                                              contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                              border: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                              ),
                                              enabledBorder: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                              ),
                                              focusedBorder: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 16),

                            // Right: QTY.
                            Expanded(
                              child: Row(
                                children: [
                                  const _StackedCubesIcon(size: 32, color: Color(0xFF334155)),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        const Text(
                                          'QTY.',
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.bold,
                                            color: Color(0xFF475569),
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        SizedBox(
                                          height: 34,
                                          child: TextField(
                                            controller: _qtyCtrl,
                                            keyboardType: TextInputType.number,
                                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                            decoration: InputDecoration(
                                              filled: true,
                                              fillColor: Colors.white,
                                              contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                              border: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                              ),
                                              enabledBorder: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                                              ),
                                              focusedBorder: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(6),
                                                borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),

                      // 6. Pricing Grid: Purchase Price, MRG (Margin in ₹), Selling Price, Live Price
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Purchase Price', isRequired: true),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _priceCtrl,
                                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                    decoration: _pricingDecoration('₹'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('MRG (Margin ₹)'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _marginCtrl,
                                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                    decoration: _pricingDecoration('₹'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Selling Price'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _slPriceCtrl,
                                    onChanged: _onSellingPriceChanged,
                                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                    decoration: _pricingDecoration('₹'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildFieldLabel('Live Price (Online)'),
                                const SizedBox(height: 4),
                                SizedBox(
                                  height: 38,
                                  child: TextField(
                                    controller: _livePriceCtrl,
                                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                                    decoration: _pricingDecoration('₹'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 24),

                      // 7. Bottom Action Buttons: Cancel (Outline) & Save (Solid Forest Green)
                      Row(
                        children: [
                          Expanded(
                            child: SizedBox(
                              height: 46,
                              child: OutlinedButton(
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: const Color(0xFF006837),
                                  side: const BorderSide(color: Color(0xFF006837), width: 1.6),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                ),
                                onPressed: () => Navigator.pop(context),
                                child: const Text(
                                  'Cancel',
                                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: SizedBox(
                              height: 46,
                              child: ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFF006837),
                                  foregroundColor: Colors.white,
                                  elevation: 0,
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                ),
                                onPressed: _isSaving ? null : _onSave,
                                child: _isSaving
                                    ? const SizedBox(
                                        width: 22,
                                        height: 22,
                                        child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                      )
                                    : const Text(
                                        'Save',
                                        style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                                      ),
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
          ],
        ),
      ),
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // HELPER WIDGETS
  // ──────────────────────────────────────────────────────────────────────────

  Widget _buildImageBox() {
    return Container(
      width: 112,
      height: 112,
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [
          // Chosen photo, else the product's current photo, else the illustration.
          Positioned.fill(
            child: InkWell(
              onTap: _choosePhoto,
              borderRadius: BorderRadius.circular(14),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: _pickedPhoto != null
                    ? Image.file(File(_pickedPhoto!.path), fit: BoxFit.contain)
                    : (_imageUrlCtrl.text.trim().startsWith('http')
                        ? Image.network(
                            _imageUrlCtrl.text.trim(),
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => const Center(child: _ChargerIsometricIllustration()),
                          )
                        : const Center(child: _ChargerIsometricIllustration())),
              ),
            ),
          ),

          // Circular Camera Action Button: camera or gallery
          Positioned(
            right: 4,
            bottom: 4,
            child: InkWell(
              onTap: _choosePhoto,
              borderRadius: BorderRadius.circular(15),
              child: Container(
                width: 28,
                height: 28,
                decoration: const BoxDecoration(
                  color: Color(0xFF334155),
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.camera_alt_outlined, color: Colors.white, size: 15),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFieldLabel(String text, {bool isRequired = false}) {
    if (!isRequired) {
      return Text(
        text,
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
      );
    }
    return RichText(
      text: TextSpan(
        text: text,
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
        children: const [
          TextSpan(text: ' *', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }

  InputDecoration _inputDecoration({String? hint}) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(fontSize: 11.5, color: Color(0xFF94A3B8)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
      ),
    );
  }

  InputDecoration _pricingDecoration(String prefix) {
    return InputDecoration(
      prefixIcon: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Text(
          prefix,
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF64748B)),
        ),
      ),
      prefixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0),
      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: Color(0xFF006837), width: 1.5),
      ),
    );
  }

  Widget _buildCategoryDropdown() {
    if (_apiCategories.isNotEmpty) {
      final ids = _apiCategories.map((c) => (c['id'] as num).toInt()).toList();
      final selected = ids.contains(_categoryId) ? _categoryId : null;
      return Container(
        height: 38,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: const Color(0xFFCBD5E1)),
        ),
        child: DropdownButtonHideUnderline(
          child: DropdownButton<int?>(
            value: selected,
            isExpanded: true,
            hint: const Text('Select category', style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
            icon: const Icon(Icons.keyboard_arrow_down_rounded, color: Color(0xFF64748B), size: 19),
            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
            items: [
              const DropdownMenuItem<int?>(value: null, child: Text('None')),
              ..._apiCategories.map((c) {
                final id = (c['id'] as num).toInt();
                return DropdownMenuItem<int?>(
                  value: id,
                  child: Text('${c['name']}', overflow: TextOverflow.ellipsis),
                );
              }),
            ],
            onChanged: (v) {
              setState(() {
                _categoryId = v;
                _subcategoryId = null;
                _subcategory = '';
                if (v != null) {
                  final match = _apiCategories.firstWhere((c) => (c['id'] as num).toInt() == v);
                  _category = match['name']?.toString() ?? 'Others';
                }
              });
            },
          ),
        ),
      );
    }
    final items = _fallbackCategories.contains(_category) ? _fallbackCategories : [_category, ..._fallbackCategories];
    return _buildDropdown<String>(
      value: _category,
      items: items,
      onChanged: (v) {
        if (v != null) setState(() => _category = v);
      },
    );
  }

  Widget _buildSubcategoryDropdown() {
    final subs = _availableSubcategories;
    final ids = subs.map((s) => (s['id'] as num).toInt()).toList();
    final selected = ids.contains(_subcategoryId) ? _subcategoryId : null;
    return Container(
      height: 38,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        color: subs.isEmpty ? const Color(0xFFF8FAFC) : Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFCBD5E1)),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<int?>(
          value: selected,
          isExpanded: true,
          hint: Text(
            subs.isEmpty ? 'No subcategories' : 'Select subcategory',
            style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
          ),
          icon: const Icon(Icons.keyboard_arrow_down_rounded, color: Color(0xFF64748B), size: 19),
          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
          items: [
            const DropdownMenuItem<int?>(value: null, child: Text('None')),
            ...subs.map((s) {
              final id = (s['id'] as num).toInt();
              return DropdownMenuItem<int?>(
                value: id,
                child: Text('${s['name']}', overflow: TextOverflow.ellipsis),
              );
            }),
          ],
          onChanged: subs.isEmpty
              ? null
              : (v) {
                  setState(() {
                    _subcategoryId = v;
                    if (v != null) {
                      final match = subs.firstWhere((s) => (s['id'] as num).toInt() == v);
                      _subcategory = match['name']?.toString() ?? '';
                    } else {
                      _subcategory = '';
                    }
                  });
                },
        ),
      ),
    );
  }

  Widget _buildDropdown<T>({
    required T value,
    required List<T> items,
    required ValueChanged<T?> onChanged,
    String Function(T)? labelBuilder,
  }) {
    return Container(
      height: 38,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFCBD5E1)),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<T>(
          value: value,
          isExpanded: true,
          icon: const Icon(Icons.keyboard_arrow_down_rounded, color: Color(0xFF64748B), size: 19),
          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
          items: items.map((e) => DropdownMenuItem(value: e, child: Text(labelBuilder != null ? labelBuilder(e) : '$e'))).toList(),
          onChanged: onChanged,
        ),
      ),
    );
  }
}

// ────────────────────────────────────────────────────────────────────────────
// CUSTOM VECTOR PAINTERS MATCHING REFERENCE IMAGE 11
// ────────────────────────────────────────────────────────────────────────────

/// Isometric Cube Header Icon
class _HeaderIsometricCube extends StatelessWidget {
  final double size;
  final Color color;

  const _HeaderIsometricCube({required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _IsometricCubePainter(color),
      ),
    );
  }
}

class _IsometricCubePainter extends CustomPainter {
  final Color color;
  _IsometricCubePainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;
    final cx = w / 2;
    final cy = h / 2;
    final r = w * 0.44;

    // Hexagon outline of isometric box
    final top = Path()
      ..moveTo(cx, cy - r)
      ..lineTo(cx + r * 0.86, cy - r * 0.5)
      ..lineTo(cx, cy)
      ..lineTo(cx - r * 0.86, cy - r * 0.5)
      ..close();
    canvas.drawPath(top, stroke);

    final left = Path()
      ..moveTo(cx - r * 0.86, cy - r * 0.5)
      ..lineTo(cx, cy)
      ..lineTo(cx, cy + r)
      ..lineTo(cx - r * 0.86, cy + r * 0.5)
      ..close();
    canvas.drawPath(left, stroke);

    final right = Path()
      ..moveTo(cx, cy)
      ..lineTo(cx + r * 0.86, cy - r * 0.5)
      ..lineTo(cx + r * 0.86, cy + r * 0.5)
      ..lineTo(cx, cy + r)
      ..close();
    canvas.drawPath(right, stroke);
  }

  @override
  bool shouldRepaint(covariant _IsometricCubePainter oldDelegate) => oldDelegate.color != color;
}

/// Weight Sack with Dollar symbol matching Reference Image 11
class _WeightSackIcon extends StatelessWidget {
  final double size;
  final Color color;

  const _WeightSackIcon({this.size = 28, this.color = const Color(0xFF334155)});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _WeightSackPainter(color),
      ),
    );
  }
}

class _WeightSackPainter extends CustomPainter {
  final Color color;
  _WeightSackPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.7
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;

    // Tied sack top loop handle
    canvas.drawArc(
      Rect.fromLTWH(w * 0.35, h * 0.05, w * 0.30, h * 0.22),
      3.14,
      3.14,
      false,
      stroke,
    );

    // Sack bell body
    final path = Path();
    path.moveTo(w * 0.33, h * 0.28);
    path.lineTo(w * 0.67, h * 0.28);
    path.quadraticBezierTo(w * 0.88, h * 0.34, w * 0.88, h * 0.70);
    path.quadraticBezierTo(w * 0.88, h * 0.92, w * 0.50, h * 0.92);
    path.quadraticBezierTo(w * 0.12, h * 0.92, w * 0.12, h * 0.70);
    path.quadraticBezierTo(w * 0.12, h * 0.34, w * 0.33, h * 0.28);
    path.close();

    canvas.drawPath(path, stroke);

    // Dollar symbol in center of sack
    final textPainter = TextPainter(
      text: TextSpan(
        text: '\$',
        style: TextStyle(
          color: color,
          fontSize: size.width * 0.36,
          fontWeight: FontWeight.bold,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();

    textPainter.paint(
      canvas,
      Offset((w - textPainter.width) / 2, h * 0.44),
    );
  }

  @override
  bool shouldRepaint(covariant _WeightSackPainter oldDelegate) => oldDelegate.color != color;
}

/// 3 Stacked Isometric Cubes matching Reference Image 11
class _StackedCubesIcon extends StatelessWidget {
  final double size;
  final Color color;

  const _StackedCubesIcon({this.size = 28, this.color = const Color(0xFF334155)});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _StackedCubesPainter(color),
      ),
    );
  }
}

class _StackedCubesPainter extends CustomPainter {
  final Color color;
  _StackedCubesPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;

    void drawCube(double cx, double cy, double s) {
      final top = Path()
        ..moveTo(cx, cy - s)
        ..lineTo(cx + s * 0.86, cy - s * 0.5)
        ..lineTo(cx, cy)
        ..lineTo(cx - s * 0.86, cy - s * 0.5)
        ..close();
      canvas.drawPath(top, stroke);

      final left = Path()
        ..moveTo(cx - s * 0.86, cy - s * 0.5)
        ..lineTo(cx, cy)
        ..lineTo(cx, cy + s)
        ..lineTo(cx - s * 0.86, cy + s * 0.5)
        ..close();
      canvas.drawPath(left, stroke);

      final right = Path()
        ..moveTo(cx, cy)
        ..lineTo(cx + s * 0.86, cy - s * 0.5)
        ..lineTo(cx + s * 0.86, cy + s * 0.5)
        ..lineTo(cx, cy + s)
        ..close();
      canvas.drawPath(right, stroke);
    }

    // Three stacked cubes matching screenshot icon
    drawCube(w * 0.32, h * 0.65, w * 0.20);
    drawCube(w * 0.68, h * 0.65, w * 0.20);
    drawCube(w * 0.50, h * 0.32, w * 0.20);
  }

  @override
  bool shouldRepaint(covariant _StackedCubesPainter oldDelegate) => oldDelegate.color != color;
}

/// 3D ERD TC-30 Charger Illustration
class _ChargerIsometricIllustration extends StatelessWidget {
  const _ChargerIsometricIllustration();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 76,
      height: 76,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // Metal Prongs
          Positioned(
            top: 6,
            left: 26,
            child: Container(
              width: 5,
              height: 14,
              decoration: BoxDecoration(
                color: const Color(0xFFCBD5E1),
                borderRadius: BorderRadius.circular(1.5),
                border: Border.all(color: const Color(0xFF94A3B8), width: 0.8),
              ),
            ),
          ),
          Positioned(
            top: 6,
            left: 44,
            child: Container(
              width: 5,
              height: 14,
              decoration: BoxDecoration(
                color: const Color(0xFFCBD5E1),
                borderRadius: BorderRadius.circular(1.5),
                border: Border.all(color: const Color(0xFF94A3B8), width: 0.8),
              ),
            ),
          ),

          // Charger Body Front Block
          Positioned(
            top: 16,
            child: Container(
              width: 52,
              height: 50,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: const Color(0xFFE2E8F0)),
                boxShadow: const [
                  BoxShadow(
                    color: Colors.black12,
                    blurRadius: 6,
                    offset: Offset(0, 3),
                  ),
                ],
              ),
              child: const Center(
                child: Text(
                  'ERD',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.8,
                    color: Color(0xFF0F172A),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

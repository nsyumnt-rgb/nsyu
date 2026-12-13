import 'package:flutter/material.dart';

enum CatalogStockFilter { all, inStock, outOfStock }
enum CatalogSortOrder { none, nameAsc, priceAsc, priceDesc }

class CatalogFilterSheet extends StatefulWidget {
  final CatalogStockFilter currentStockFilter;
  final CatalogSortOrder currentSortOrder;
  final List<String> availableSubcategories;
  final String selectedSubcategory;
  final List<String> availableCompanies;
  final Set<String> selectedCompanies;
  final List<String> availableModels;
  final Set<String> selectedModels;
  final List<String> availableBoxes;
  final String selectedBox;
  final List<String> availableRacks;
  final String selectedRack;
  final ValueChanged<CatalogStockFilter> onStockFilterChanged;
  final ValueChanged<CatalogSortOrder> onSortOrderChanged;
  final ValueChanged<String> onSubcategoryChanged;
  final ValueChanged<Set<String>> onCompaniesChanged;
  final ValueChanged<Set<String>> onModelsChanged;
  final ValueChanged<String> onBoxChanged;
  final ValueChanged<String> onRackChanged;
  final VoidCallback onResetAll;

  const CatalogFilterSheet({
    super.key,
    required this.currentStockFilter,
    required this.currentSortOrder,
    this.availableSubcategories = const [],
    this.selectedSubcategory = 'All',
    this.availableCompanies = const [],
    this.selectedCompanies = const {},
    this.availableModels = const [],
    this.selectedModels = const {},
    this.availableBoxes = const [],
    this.selectedBox = 'All',
    this.availableRacks = const [],
    this.selectedRack = 'All',
    required this.onStockFilterChanged,
    required this.onSortOrderChanged,
    required this.onSubcategoryChanged,
    required this.onCompaniesChanged,
    required this.onModelsChanged,
    required this.onBoxChanged,
    required this.onRackChanged,
    required this.onResetAll,
  });

  static void show(
    BuildContext context, {
    required CatalogStockFilter currentStockFilter,
    required CatalogSortOrder currentSortOrder,
    List<String> availableSubcategories = const [],
    String selectedSubcategory = 'All',
    List<String> availableCompanies = const [],
    Set<String> selectedCompanies = const {},
    List<String> availableModels = const [],
    Set<String> selectedModels = const {},
    List<String> availableBoxes = const [],
    String selectedBox = 'All',
    List<String> availableRacks = const [],
    String selectedRack = 'All',
    required ValueChanged<CatalogStockFilter> onStockFilterChanged,
    required ValueChanged<CatalogSortOrder> onSortOrderChanged,
    required ValueChanged<String> onSubcategoryChanged,
    required ValueChanged<Set<String>> onCompaniesChanged,
    required ValueChanged<Set<String>> onModelsChanged,
    required ValueChanged<String> onBoxChanged,
    required ValueChanged<String> onRackChanged,
    required VoidCallback onResetAll,
  }) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => CatalogFilterSheet(
        currentStockFilter: currentStockFilter,
        currentSortOrder: currentSortOrder,
        availableSubcategories: availableSubcategories,
        selectedSubcategory: selectedSubcategory,
        availableCompanies: availableCompanies,
        selectedCompanies: selectedCompanies,
        availableModels: availableModels,
        selectedModels: selectedModels,
        availableBoxes: availableBoxes,
        selectedBox: selectedBox,
        availableRacks: availableRacks,
        selectedRack: selectedRack,
        onStockFilterChanged: onStockFilterChanged,
        onSortOrderChanged: onSortOrderChanged,
        onSubcategoryChanged: onSubcategoryChanged,
        onCompaniesChanged: onCompaniesChanged,
        onModelsChanged: onModelsChanged,
        onBoxChanged: onBoxChanged,
        onRackChanged: onRackChanged,
        onResetAll: onResetAll,
      ),
    );
  }

  @override
  State<CatalogFilterSheet> createState() => _CatalogFilterSheetState();
}

class _CatalogFilterSheetState extends State<CatalogFilterSheet> {
  late CatalogStockFilter _stock;
  late CatalogSortOrder _sort;
  late String _subcat;
  late Set<String> _companies;
  late Set<String> _models;
  late String _box;
  late String _rack;

  @override
  void initState() {
    super.initState();
    _stock = widget.currentStockFilter;
    _sort = widget.currentSortOrder;
    _subcat = widget.selectedSubcategory;
    _companies = Set<String>.from(widget.selectedCompanies);
    _models = Set<String>.from(widget.selectedModels);
    _box = widget.selectedBox;
    _rack = widget.selectedRack;
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      initialChildSize: 0.78,
      maxChildSize: 0.92,
      minChildSize: 0.45,
      expand: false,
      builder: (ctx, scrollCtrl) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Filter & Sort Products',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextButton(
                        onPressed: () {
                          widget.onResetAll();
                          Navigator.pop(ctx);
                        },
                        child: const Text('Reset All'),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                ],
              ),
              const Divider(),
              Expanded(
                child: ListView(
                  controller: scrollCtrl,
                  children: [
                    if (widget.availableCompanies.isNotEmpty) ...[
                      _sectionTitle('Company (Multi-Select)'),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 7,
                        runSpacing: 7,
                        children: widget.availableCompanies.map((c) {
                          final selected = _companies.contains(c);
                          return FilterChip(
                            label: Text(c, style: TextStyle(fontSize: 12, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                            selected: selected,
                            selectedColor: const Color(0xFFD1FAE5),
                            checkmarkColor: const Color(0xFF047857),
                            onSelected: (v) {
                              setState(() {
                                if (v) {
                                  _companies.add(c);
                                } else {
                                  _companies.remove(c);
                                }
                              });
                              widget.onCompaniesChanged(Set<String>.from(_companies));
                            },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (widget.availableModels.isNotEmpty) ...[
                      _sectionTitle('Model (Multi-Select)'),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 7,
                        runSpacing: 7,
                        children: widget.availableModels.map((m) {
                          final selected = _models.contains(m);
                          return FilterChip(
                            label: Text(m, style: TextStyle(fontSize: 12, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                            selected: selected,
                            selectedColor: const Color(0xFFEFF6FF),
                            checkmarkColor: const Color(0xFF1D4ED8),
                            onSelected: (v) {
                              setState(() {
                                if (v) {
                                  _models.add(m);
                                } else {
                                  _models.remove(m);
                                }
                              });
                              widget.onModelsChanged(Set<String>.from(_models));
                            },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (widget.availableSubcategories.isNotEmpty) ...[
                      _sectionTitle('Subcategory'),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 7,
                        runSpacing: 7,
                        children: ['All', ...widget.availableSubcategories].map((s) {
                          final selected = _subcat == s;
                          return ChoiceChip(
                            label: Text(s, style: const TextStyle(fontSize: 12)),
                            selected: selected,
                            selectedColor: const Color(0xFF047857),
                            labelStyle: TextStyle(color: selected ? Colors.white : const Color(0xFF1E293B)),
                            onSelected: (_) {
                              setState(() => _subcat = s);
                              widget.onSubcategoryChanged(s);
                            },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (widget.availableBoxes.isNotEmpty || widget.availableRacks.isNotEmpty) ...[
                      Row(
                        children: [
                          if (widget.availableBoxes.isNotEmpty)
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  _sectionTitle('Box'),
                                  const SizedBox(height: 6),
                                  _simpleDropdown(
                                    value: _box,
                                    items: ['All', ...widget.availableBoxes],
                                    onChanged: (v) {
                                      if (v == null) return;
                                      setState(() => _box = v);
                                      widget.onBoxChanged(v);
                                    },
                                  ),
                                ],
                              ),
                            ),
                          if (widget.availableBoxes.isNotEmpty && widget.availableRacks.isNotEmpty)
                            const SizedBox(width: 12),
                          if (widget.availableRacks.isNotEmpty)
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  _sectionTitle('Rack'),
                                  const SizedBox(height: 6),
                                  _simpleDropdown(
                                    value: _rack,
                                    items: ['All', ...widget.availableRacks],
                                    onChanged: (v) {
                                      if (v == null) return;
                                      setState(() => _rack = v);
                                      widget.onRackChanged(v);
                                    },
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 16),
                    ],
                    _sectionTitle('Stock Availability'),
                    ListTile(
                      dense: true,
                      leading: const Icon(Icons.all_inclusive, color: Color(0xFF047857)),
                      title: const Text('All Products'),
                      trailing: _stock == CatalogStockFilter.all ? const Icon(Icons.check, color: Color(0xFF047857)) : null,
                      onTap: () {
                        setState(() => _stock = CatalogStockFilter.all);
                        widget.onStockFilterChanged(CatalogStockFilter.all);
                      },
                    ),
                    ListTile(
                      dense: true,
                      leading: const Icon(Icons.check_circle_outline, color: Color(0xFF059669)),
                      title: const Text('In Stock Only'),
                      trailing: _stock == CatalogStockFilter.inStock ? const Icon(Icons.check, color: Color(0xFF047857)) : null,
                      onTap: () {
                        setState(() => _stock = CatalogStockFilter.inStock);
                        widget.onStockFilterChanged(CatalogStockFilter.inStock);
                      },
                    ),
                    ListTile(
                      dense: true,
                      leading: const Icon(Icons.highlight_off, color: Color(0xFFDC2626)),
                      title: const Text('Out of Stock Only'),
                      trailing: _stock == CatalogStockFilter.outOfStock ? const Icon(Icons.check, color: Color(0xFF047857)) : null,
                      onTap: () {
                        setState(() => _stock = CatalogStockFilter.outOfStock);
                        widget.onStockFilterChanged(CatalogStockFilter.outOfStock);
                      },
                    ),
                    const SizedBox(height: 10),
                    _sectionTitle('Sort Order'),
                    ListTile(
                      dense: true,
                      leading: const Icon(Icons.sort_by_alpha, color: Color(0xFF1E293B)),
                      title: const Text('Sort by Name (A-Z)'),
                      trailing: _sort == CatalogSortOrder.nameAsc ? const Icon(Icons.check, color: Color(0xFF047857)) : null,
                      onTap: () {
                        setState(() => _sort = CatalogSortOrder.nameAsc);
                        widget.onSortOrderChanged(CatalogSortOrder.nameAsc);
                      },
                    ),
                    ListTile(
                      dense: true,
                      leading: const Icon(Icons.currency_rupee, color: Color(0xFF1E293B)),
                      title: const Text('Sort by Selling Price (Low to High)'),
                      trailing: _sort == CatalogSortOrder.priceAsc ? const Icon(Icons.check, color: Color(0xFF047857)) : null,
                      onTap: () {
                        setState(() => _sort = CatalogSortOrder.priceAsc);
                        widget.onSortOrderChanged(CatalogSortOrder.priceAsc);
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                height: 44,
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: const Color(0xFF047857)),
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Done', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _sectionTitle(String t) => Text(
        t.toUpperCase(),
        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 0.5, color: Color(0xFF64748B)),
      );

  Widget _simpleDropdown({
    required String value,
    required List<String> items,
    required ValueChanged<String?> onChanged,
  }) {
    final safeVal = items.contains(value) ? value : items.first;
    return Container(
      height: 38,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFCBD5E1)),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: safeVal,
          isExpanded: true,
          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
          items: items.map((e) => DropdownMenuItem(value: e, child: Text(e == 'All' ? 'All' : e))).toList(),
          onChanged: onChanged,
        ),
      ),
    );
  }
}

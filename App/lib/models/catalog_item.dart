/// Product model used for Card Catalog, Inventory and Product Editing
class CatalogItem {
  final int sNo;
  final int? id;
  String code;
  String name;
  String specs;
  int stdPkg;
  int qty;
  double price;
  String margin;
  double slPrice;
  double? livePrice;
  String category;
  int? categoryId;
  int? subcategoryId;
  String subcategory;
  String brand;
  String model;
  String boxNumber;
  String rackNumber;
  String unit;
  String hsnSac;
  String description;
  String imageUrl;
  String visibility;
  bool isActive;

  CatalogItem({
    required this.sNo,
    this.id,
    required this.code,
    required this.name,
    required this.specs,
    required this.stdPkg,
    required this.qty,
    required this.price,
    required this.margin,
    required this.slPrice,
    this.livePrice,
    required this.category,
    this.categoryId,
    this.subcategoryId,
    this.subcategory = '',
    required this.brand,
    this.model = '',
    this.boxNumber = '',
    this.rackNumber = '',
    required this.unit,
    required this.hsnSac,
    required this.description,
    this.imageUrl = '',
    this.visibility = 'both',
    this.isActive = true,
  });

  double get marginAmount => slPrice - price;

  double get marginPercent => slPrice > 0 ? ((slPrice - price) / slPrice) * 100.0 : 0.0;

  double get stockValue => (qty > 0 ? qty : 0) * price;

  List<String> get companies =>
      brand.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();

  List<String> get models =>
      model.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();

  CatalogItem copyWith({
    int? sNo,
    int? id,
    String? code,
    String? name,
    String? specs,
    int? stdPkg,
    int? qty,
    double? price,
    String? margin,
    double? slPrice,
    double? livePrice,
    String? category,
    int? categoryId,
    int? subcategoryId,
    String? subcategory,
    String? brand,
    String? model,
    String? boxNumber,
    String? rackNumber,
    String? unit,
    String? hsnSac,
    String? description,
    String? imageUrl,
    String? visibility,
    bool? isActive,
  }) {
    return CatalogItem(
      sNo: sNo ?? this.sNo,
      id: id ?? this.id,
      code: code ?? this.code,
      name: name ?? this.name,
      specs: specs ?? this.specs,
      stdPkg: stdPkg ?? this.stdPkg,
      qty: qty ?? this.qty,
      price: price ?? this.price,
      margin: margin ?? this.margin,
      slPrice: slPrice ?? this.slPrice,
      livePrice: livePrice ?? this.livePrice,
      category: category ?? this.category,
      categoryId: categoryId ?? this.categoryId,
      subcategoryId: subcategoryId ?? this.subcategoryId,
      subcategory: subcategory ?? this.subcategory,
      brand: brand ?? this.brand,
      model: model ?? this.model,
      boxNumber: boxNumber ?? this.boxNumber,
      rackNumber: rackNumber ?? this.rackNumber,
      unit: unit ?? this.unit,
      hsnSac: hsnSac ?? this.hsnSac,
      description: description ?? this.description,
      imageUrl: imageUrl ?? this.imageUrl,
      visibility: visibility ?? this.visibility,
      isActive: isActive ?? this.isActive,
    );
  }
}


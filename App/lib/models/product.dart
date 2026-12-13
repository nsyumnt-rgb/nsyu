import '../config/supabase_config.dart';

class Product {
  /// Row number for display (S.No.). Not the database id — use [id].
  final int sno;

  /// The product's database id from the API; null for Excel-only rows.
  final int? id;
  final String code;
  final String? referenceCode;
  final String desc;
  final String spec;
  final int pkg;
  final String category;
  final int? categoryId;
  final int? subcategoryId;
  final String? subcategory;
  final String? brand;
  final String? model;
  final String? boxNumber;
  final String? rackNumber;
  final String? barcode;
  final double purchase;
  final double marginPrice;
  final double sellingPrice;
  final double? livePrice;
  final int stock;

  /// Cover photo (primary first, as the website orders them), if any.
  final String? imageUrl;

  /// Where the product is offered: both / marketplace / pos / hidden
  /// (products.visibility, the website's "Show in").
  final String visibility;

  /// active / inactive. A deactivated product counts as hidden.
  final String status;

  Product({
    required this.sno,
    this.id,
    required this.code,
    this.referenceCode,
    required this.desc,
    required this.spec,
    required this.pkg,
    required this.category,
    this.categoryId,
    this.subcategoryId,
    this.subcategory,
    this.brand,
    this.model,
    this.boxNumber,
    this.rackNumber,
    this.barcode,
    required this.purchase,
    required this.marginPrice,
    required this.sellingPrice,
    this.livePrice,
    required this.stock,
    this.imageUrl,
    this.visibility = 'both',
    this.status = 'active',
  });

  static const visibilities = ['both', 'marketplace', 'pos', 'hidden'];

  /// What "Show in" displays (inactive products count as hidden).
  String get showIn {
    if (status == 'inactive') return 'hidden';
    return visibilities.contains(visibility) ? visibility : 'both';
  }

  /// Offered in POS billing.
  bool get isPosVisible => showIn == 'both' || showIn == 'pos';

  /// Kept for backward compatibility with code that expects "the price to
  /// sell at" — this is the Selling Price column
  /// (Purchase Price + Margin Price).
  double get slPrice => sellingPrice;

  /// Effective price for online vs counter
  double get effectiveLivePrice => livePrice ?? sellingPrice;

  /// Comma-separated companies (single or multiple)
  List<String> get companies {
    final raw = (brand ?? '').trim();
    if (raw.isEmpty) return const [];
    return raw.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
  }

  /// Comma-separated compatible phone models (single or multiple)
  List<String> get models {
    final raw = (model ?? '').trim();
    if (raw.isEmpty) return const [];
    return raw.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
  }

  /// Clean Box & Rack location label
  String get boxRackLabel {
    final b = (boxNumber ?? '').trim();
    final r = (rackNumber ?? '').trim();
    if (b.isNotEmpty && r.isNotEmpty) return 'Box $b · Rack $r';
    if (b.isNotEmpty) return 'Box $b';
    if (r.isNotEmpty) return 'Rack $r';
    return '';
  }

  /// Margin amount in ₹ (Selling Price - Purchase Price)
  double get marginAmount => marginPrice > 0 ? marginPrice : (sellingPrice - purchase);

  /// Margin percentage relative to selling price:
  /// ((Selling Price - Purchase Price) / Selling Price) * 100.
  /// Returns 0.0 safely when sellingPrice <= 0.
  double get marginPercent {
    if (sellingPrice <= 0) return 0.0;
    final m = marginAmount;
    return (m / sellingPrice) * 100.0;
  }

  /// Reads a cell from [row] given a header->index map [col], trying each
  /// name in [names] in order (case-insensitive, whitespace-normalized).
  static String readCell(List<dynamic> row, Map<String, int> col, List<String> names) {
    for (final n in names) {
      final idx = col[n];
      if (idx != null && idx < row.length && row[idx] != null) {
        final v = row[idx].toString().trim();
        if (v.isNotEmpty) return v;
      }
    }
    return '';
  }

  /// Builds a Product from a raw CSV row, given a header->index map.
  /// Matches the Product.xlsx columns:
  /// S.No. | Code | Description | Category | Voltage/Amp/Type | Std.Pkg. |
  /// Purchase Price | Margin Price | Selling Price | Stock
  factory Product.fromRow(
    List<dynamic> row,
    Map<String, int> col, {
    String? fallbackCategory,
  }) {
    final snoStr = readCell(row, col, ['sno', 's.no.', 's.no', 'sr no', 'sr.no', '#']);
    final pkgStr = readCell(row, col, [
      'pkg',
      'std.pkg.',
      'std.pkg',
      'std pkg',
      'package',
      'pack',
      'moq',
    ]);
    final categoryFromSheet = readCell(row, col, ['category', 'cat', 'group']);
    final subcatFromSheet = readCell(row, col, ['subcategory', 'sub_category', 'sub category', 'subcat']);
    final boxFromSheet = readCell(row, col, ['box', 'box_number', 'box no', 'box number']);
    final rackFromSheet = readCell(row, col, ['rack', 'rack_number', 'rack no', 'rack number']);
    final companyFromSheet = readCell(row, col, ['company', 'brand']);
    final modelFromSheet = readCell(row, col, ['model', 'models']);
    final showFromSheet = readCell(row, col, ['show', 'visibility', 'show in']).toLowerCase();
    final purchaseStr = readCell(row, col, [
      'purchase',
      'purchase price',
      'cost',
      'cost price',
      'price',
      'price (incl. gst)',
      'mrp',
      'rate',
    ]);
    final marginStr = readCell(row, col, [
      'margin price',
      'margin (₹)',
      'margin(rs)',
      'margin rs',
      'margin',
    ]);
    final sellingStr = readCell(row, col, [
      'selling price',
      'selling',
      'sale price',
      'sl-price',
      'sl price',
      'slprice',
    ]);
    final liveFromSheet = double.tryParse(readCell(row, col, ['live price', 'live_price', 'live']).replaceAll(',', ''));
    final stockStr = readCell(row, col, ['stock', 'current stock', 'opening stock', 'qty', 'quantity', 'in stock']);

    final purchase = double.tryParse(purchaseStr.replaceAll(',', '')) ?? 0;
    final margin = double.tryParse(marginStr.replaceAll(',', '')) ?? 0;
    final sellingFromSheet = double.tryParse(sellingStr.replaceAll(',', ''));
    final selling = sellingFromSheet ?? (purchase + margin);
    final normShow = switch (showFromSheet) {
      'mkt' || 'marketplace' => 'marketplace',
      'pos' => 'pos',
      'hide' || 'hidden' => 'hidden',
      _ => 'both',
    };

    return Product(
      sno: int.tryParse(snoStr) ?? 0,
      code: readCell(row, col, [
        'code',
        'code no.',
        'code no',
        'item code',
        'product code',
        'sku',
      ]),
      desc: readCell(row, col, [
        'description',
        'product description',
        'product',
        'product name',
        'item',
        'desc',
      ]),
      spec: readCell(row, col, [
        'voltage/amp/type',
        'spec',
        'specification',
        'specifications',
      ]),
      pkg: int.tryParse(pkgStr) ?? 0,
      category: categoryFromSheet.isNotEmpty ? categoryFromSheet : (fallbackCategory ?? 'Other'),
      subcategory: subcatFromSheet.isNotEmpty ? subcatFromSheet : null,
      brand: companyFromSheet.isNotEmpty ? companyFromSheet : null,
      model: modelFromSheet.isNotEmpty ? modelFromSheet : null,
      boxNumber: boxFromSheet.isNotEmpty ? boxFromSheet : null,
      rackNumber: rackFromSheet.isNotEmpty ? rackFromSheet : null,
      purchase: purchase,
      marginPrice: margin,
      sellingPrice: selling,
      livePrice: liveFromSheet,
      stock: int.tryParse(stockStr) ?? 0,
      visibility: normShow,
    );
  }

  /// Builds a Product from Supabase PostgreSQL record
  factory Product.fromSupabase(Map<String, dynamic> json, {int? index}) {
    final purchase =
        (json['purchase_price'] != null) ? (double.tryParse(json['purchase_price'].toString()) ?? 0.0) : 0.0;
    final selling = (json['selling_price'] != null) ? (double.tryParse(json['selling_price'].toString()) ?? 0.0) : 0.0;
    final margin = (selling - purchase) > 0 ? (selling - purchase) : 0.0;

    int currentStock = 0;
    if (json['current_stock'] != null) {
      currentStock = int.tryParse(json['current_stock'].toString()) ?? 0;
    } else if (json['currentStock'] != null) {
      currentStock = int.tryParse(json['currentStock'].toString()) ?? 0;
    } else if (json['stock'] != null) {
      currentStock = int.tryParse(json['stock'].toString()) ?? 0;
    } else if (json['stocks'] is List && (json['stocks'] as List).isNotEmpty) {
      final stocksList = (json['stocks'] as List).whereType<Map>().toList();
      final match = stocksList.firstWhere(
        (s) => s['shop_id']?.toString() == SupabaseConfig.shopId.toString(),
        orElse: () => stocksList.isNotEmpty ? stocksList.first : const {},
      );
      if (match.isNotEmpty) {
        currentStock = int.tryParse(match['current_stock']?.toString() ?? '0') ?? 0;
      }
    }

    String categoryName = 'Other';
    int? categoryIdVal = json['category_id'] is int
        ? json['category_id'] as int
        : int.tryParse(json['category_id']?.toString() ?? '');
    if (json['category'] is Map) {
      categoryName = json['category']['name']?.toString() ?? 'Other';
      categoryIdVal ??= int.tryParse(json['category']['id']?.toString() ?? '');
    } else if (json['category'] != null && json['category'].toString().isNotEmpty) {
      categoryName = json['category'].toString();
    } else if (json['brand'] != null && json['brand'].toString().isNotEmpty) {
      categoryName = json['brand'].toString();
    }

    String? subcategoryName;
    int? subcategoryIdVal = json['subcategory_id'] is int
        ? json['subcategory_id'] as int
        : int.tryParse(json['subcategory_id']?.toString() ?? '');
    if (json['subcategory'] is Map) {
      subcategoryName = json['subcategory']['name']?.toString();
      subcategoryIdVal ??= int.tryParse(json['subcategory']['id']?.toString() ?? '');
    } else if (json['subcategory'] != null && json['subcategory'].toString().trim().isNotEmpty) {
      subcategoryName = json['subcategory'].toString().trim();
    }

    final attrs = json['category_attributes'] is Map ? json['category_attributes'] as Map : const {};
    final firstStock = (json['stocks'] is List && (json['stocks'] as List).isNotEmpty && (json['stocks'] as List).first is Map)
        ? (json['stocks'] as List).first as Map
        : const {};
    final firstBoxStock = (json['boxStocks'] is List && (json['boxStocks'] as List).isNotEmpty && (json['boxStocks'] as List).first is Map)
        ? (json['boxStocks'] as List).first as Map
        : const {};

    final boxVal = (json['box_number'] ??
            json['boxNumber'] ??
            attrs['box'] ??
            attrs['box_number'] ??
            firstStock['box_number'] ??
            firstBoxStock['box_number'] ??
            '')
        .toString()
        .trim();
    final rackVal = (json['rack_number'] ??
            json['rackNumber'] ??
            attrs['rack'] ??
            attrs['rack_number'] ??
            firstStock['rack_number'] ??
            firstBoxStock['rack_number'] ??
            '')
        .toString()
        .trim();

    final rawCompany = (attrs['company'] ?? json['brand'] ?? attrs['brand'] ?? '').toString().trim();
    final rawModel = (attrs['model'] ?? json['model'] ?? '').toString().trim();
    final compatModels = <String>[];
    if (json['compatibleModels'] is List) {
      for (final m in json['compatibleModels'] as List) {
        if (m is Map && (m['name']?.toString().trim().isNotEmpty ?? false)) {
          compatModels.add(m['name'].toString().trim());
        } else if (m != null && m.toString().trim().isNotEmpty) {
          compatModels.add(m.toString().trim());
        }
      }
    }
    final combinedModels = <String>[];
    final seenModels = <String>{};
    for (final part in [
      ...rawModel.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty),
      ...compatModels,
    ]) {
      if (seenModels.add(part.toLowerCase())) {
        combinedModels.add(part);
      }
    }
    final modelVal = combinedModels.join(', ');

    final livePriceVal = json['live_price'] != null && json['live_price'].toString().trim().isNotEmpty
        ? double.tryParse(json['live_price'].toString())
        : (json['livePrice'] != null ? double.tryParse(json['livePrice'].toString()) : null);

    final idVal = json['id'];
    final snoVal = index ?? (idVal is int ? idVal : int.tryParse(idVal?.toString() ?? '')) ?? 1;
    final refCode = json['reference_code']?.toString() ?? json['referenceCode']?.toString();
    final barcodeVal = json['barcode']?.toString();

    return Product(
      sno: snoVal,
      id: idVal is int ? idVal : int.tryParse(idVal?.toString() ?? ''),
      code: json['sku']?.toString() ?? json['code']?.toString() ?? '',
      referenceCode: refCode,
      desc: json['name']?.toString() ?? json['desc']?.toString() ?? '',
      spec: json['description']?.toString() ?? json['spec']?.toString() ?? '',
      pkg: int.tryParse(json['min_stock']?.toString() ?? json['pkg']?.toString() ?? '1') ?? 1,
      category: categoryName,
      categoryId: categoryIdVal,
      subcategoryId: subcategoryIdVal,
      subcategory: subcategoryName,
      brand: rawCompany.isNotEmpty ? rawCompany : null,
      model: modelVal.isNotEmpty ? modelVal : null,
      boxNumber: boxVal.isNotEmpty ? boxVal : null,
      rackNumber: rackVal.isNotEmpty ? rackVal : null,
      barcode: barcodeVal,
      purchase: purchase,
      marginPrice: margin,
      sellingPrice: selling,
      livePrice: livePriceVal,
      stock: currentStock,
      imageUrl: _coverImage(json),
      visibility: json['visibility']?.toString() ?? 'both',
      status: json['status']?.toString() ?? 'active',
    );
  }

  /// Saves the product for the offline cache. Read it back with
  /// `Product.fromSupabase(json, index: json['sno'])`.
  Map<String, dynamic> toCacheJson() => {
        'sno': sno,
        'id': id,
        'sku': code,
        'reference_code': referenceCode,
        'name': desc,
        'description': spec,
        'min_stock': pkg,
        'category': category,
        'category_id': categoryId,
        'subcategory_id': subcategoryId,
        'subcategory': subcategory,
        'brand': brand,
        'model': model,
        'box_number': boxNumber,
        'rack_number': rackNumber,
        'barcode': barcode,
        'purchase_price': purchase,
        'selling_price': sellingPrice,
        'live_price': livePrice,
        'current_stock': stock,
        'imageUrl': imageUrl,
        'visibility': visibility,
        'status': status,
      };

  /// First photo from the API's `images` list (already sorted primary-first),
  /// made absolute when the server returns a path like /uploads/….
  static String? _coverImage(Map<String, dynamic> json) {
    String? url = json['imageUrl']?.toString() ?? json['image_url']?.toString();
    final images = json['images'];
    if ((url == null || url.isEmpty) && images is List && images.isNotEmpty) {
      Map? pick;
      for (final i in images) {
        if (i is Map && (i['is_primary'] == true || i['is_primary'] == 1)) {
          pick = i;
          break;
        }
      }
      final first = pick ?? images.first;
      url = first is Map ? first['url']?.toString() : first?.toString();
    }
    if (url == null || url.trim().isEmpty) return null;
    url = url.trim();
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return url.startsWith('/') ? '$origin$url' : '$origin/$url';
  }

  Product copyWith({
    double? marginPrice,
    double? sellingPrice,
    double? livePrice,
    int? stock,
    String? referenceCode,
    String? visibility,
    String? status,
    String? category,
    int? categoryId,
    int? subcategoryId,
    String? subcategory,
    String? brand,
    String? model,
    String? boxNumber,
    String? rackNumber,
  }) =>
      Product(
        sno: sno,
        id: id,
        code: code,
        referenceCode: referenceCode ?? this.referenceCode,
        desc: desc,
        spec: spec,
        pkg: pkg,
        category: category ?? this.category,
        categoryId: categoryId ?? this.categoryId,
        subcategoryId: subcategoryId ?? this.subcategoryId,
        subcategory: subcategory ?? this.subcategory,
        brand: brand ?? this.brand,
        model: model ?? this.model,
        boxNumber: boxNumber ?? this.boxNumber,
        rackNumber: rackNumber ?? this.rackNumber,
        barcode: barcode,
        purchase: purchase,
        marginPrice: marginPrice ?? this.marginPrice,
        sellingPrice: sellingPrice ?? this.sellingPrice,
        livePrice: livePrice ?? this.livePrice,
        stock: stock ?? this.stock,
        imageUrl: imageUrl,
        visibility: visibility ?? this.visibility,
        status: status ?? this.status,
      );

  bool matchesQuery(String q) {
    if (q.isEmpty) return true;
    final needle = q.toLowerCase();
    return code.toLowerCase().contains(needle) ||
        (referenceCode?.toLowerCase().contains(needle) ?? false) ||
        desc.toLowerCase().contains(needle) ||
        spec.toLowerCase().contains(needle) ||
        category.toLowerCase().contains(needle) ||
        (subcategory?.toLowerCase().contains(needle) ?? false) ||
        (brand?.toLowerCase().contains(needle) ?? false) ||
        (model?.toLowerCase().contains(needle) ?? false) ||
        (boxNumber?.toLowerCase().contains(needle) ?? false) ||
        (rackNumber?.toLowerCase().contains(needle) ?? false) ||
        (barcode?.toLowerCase().contains(needle) ?? false);
  }
}

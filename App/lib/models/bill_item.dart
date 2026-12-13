import 'product.dart';

class BillItem {
  final int? productId;
  final String code;
  final String desc;
  final String spec;
  final String? category;
  final String? subcategory;
  final String? brand;
  final String? model;
  final String? boxNumber;
  final String? rackNumber;
  final String? imageUrl;
  double price; // SL or Live price at time of adding (editable)
  int qty;
  int availableStock;

  BillItem({
    this.productId,
    required this.code,
    required this.desc,
    required this.spec,
    this.category,
    this.subcategory,
    this.brand,
    this.model,
    this.boxNumber,
    this.rackNumber,
    this.imageUrl,
    required this.price,
    this.qty = 1,
    this.availableStock = 0,
  });

  factory BillItem.fromProduct(Product p, {bool useLivePrice = false}) => BillItem(
        productId: p.id,
        code: p.code,
        desc: p.desc,
        spec: p.spec,
        category: p.category,
        subcategory: p.subcategory,
        brand: p.brand,
        model: p.model,
        boxNumber: p.boxNumber,
        rackNumber: p.rackNumber,
        imageUrl: p.imageUrl,
        price: useLivePrice ? p.effectiveLivePrice : p.slPrice,
        availableStock: p.stock,
      );

  double get amount => price * qty;
}

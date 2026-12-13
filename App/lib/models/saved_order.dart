import 'saved_bill.dart' show stampNumberPattern;
import 'bill_pdf_data.dart';

enum OrderStatus {
  draft,
  pending,
  confirmed,
  processing,
  readyForPickup,
  dispatched,
  shipped,
  delivered,
  onHold,
  returned,
  cancelled,
  convertedToBill,
}

class PaymentMethodMaster {
  final String code;
  final String label;
  const PaymentMethodMaster(this.code, this.label);

  static const all = <PaymentMethodMaster>[
    PaymentMethodMaster('cash', 'Cash'),
    PaymentMethodMaster('upi', 'UPI'),
    PaymentMethodMaster('bank_transfer', 'Bank Transfer'),
    PaymentMethodMaster('card', 'Credit / Debit Card'),
    PaymentMethodMaster('cheque', 'Cheque'),
    PaymentMethodMaster('wallet', 'Wallet'),
    PaymentMethodMaster('khata', 'Khata (Pay Later)'),
    PaymentMethodMaster('other', 'Other'),
  ];

  static String normalizeCode(String? raw) {
    final s = (raw ?? 'cash').trim().toLowerCase();
    if (s.isEmpty || s == 'cash') return 'cash';
    if (s.contains('upi')) return 'upi';
    if (s.contains('bank') || s.contains('transfer') || s.contains('neft') || s.contains('rtgs')) {
      return 'bank_transfer';
    }
    if (s.contains('card') || s.contains('credit/debit')) return 'card';
    if (s.contains('cheque') || s.contains('check')) return 'cheque';
    if (s.contains('wallet')) return 'wallet';
    if (s.contains('khata') || s.contains('pay later') || s.contains('credit')) return 'khata';
    return 'other';
  }

  static String labelFor(String? raw) {
    final code = normalizeCode(raw);
    return all.firstWhere((m) => m.code == code, orElse: () => all.last).label;
  }
}

class PaymentStatusCatalog {
  static const all = <String>[
    'Unpaid',
    'Partially Paid',
    'Paid',
    'Overpaid',
    'Refund Pending',
    'Partially Refunded',
    'Refunded',
    'Failed',
  ];

  static String normalize(String? raw) {
    final s = (raw ?? '').trim().toLowerCase().replaceAll(RegExp(r'[_-]+'), ' ');
    if (s == 'partially paid' || s == 'partial') return 'Partially Paid';
    if (s == 'paid' || s == 'completed') return 'Paid';
    if (s == 'overpaid' || s == 'excess') return 'Overpaid';
    if (s == 'refund pending') return 'Refund Pending';
    if (s == 'partially refunded') return 'Partially Refunded';
    if (s == 'refunded') return 'Refunded';
    if (s == 'failed') return 'Failed';
    return 'Unpaid';
  }
}

extension OrderStatusLabel on OrderStatus {
  String get label {
    switch (this) {
      case OrderStatus.draft:
        return 'Draft';
      case OrderStatus.pending:
        return 'Pending';
      case OrderStatus.confirmed:
        return 'Confirmed';
      case OrderStatus.processing:
        return 'Processing';
      case OrderStatus.readyForPickup:
        return 'Ready for Pickup';
      case OrderStatus.dispatched:
        return 'Dispatched';
      case OrderStatus.shipped:
        return 'Shipped';
      case OrderStatus.delivered:
        return 'Delivered';
      case OrderStatus.onHold:
        return 'On Hold';
      case OrderStatus.returned:
        return 'Returned';
      case OrderStatus.cancelled:
        return 'Cancelled';
      case OrderStatus.convertedToBill:
        return 'Billed';
    }
  }

  String get apiKey {
    switch (this) {
      case OrderStatus.draft:
        return 'draft';
      case OrderStatus.pending:
        return 'pending';
      case OrderStatus.confirmed:
        return 'confirmed';
      case OrderStatus.processing:
        return 'processing';
      case OrderStatus.readyForPickup:
        return 'ready_for_pickup';
      case OrderStatus.dispatched:
        return 'dispatched';
      case OrderStatus.shipped:
        return 'shipped';
      case OrderStatus.delivered:
        return 'delivered';
      case OrderStatus.onHold:
        return 'on_hold';
      case OrderStatus.returned:
        return 'returned';
      case OrderStatus.cancelled:
        return 'cancelled';
      case OrderStatus.convertedToBill:
        return 'converted_to_bill';
    }
  }

  // Alias for backward compatibility
  static OrderStatus get ordered => OrderStatus.pending;

  static OrderStatus fromLabel(String s) {
    final norm = s.toLowerCase().trim().replaceAll(RegExp(r'[\s-]+'), '_');
    switch (norm) {
      case 'draft':
        return OrderStatus.draft;
      case 'confirmed':
        return OrderStatus.confirmed;
      case 'processing':
        return OrderStatus.processing;
      case 'ready_for_pickup':
      case 'ready':
      case 'ready_for_collection':
        return OrderStatus.readyForPickup;
      case 'dispatched':
        return OrderStatus.dispatched;
      case 'shipped':
        return OrderStatus.shipped;
      case 'delivered':
      case 'completed':
        return OrderStatus.delivered;
      case 'on_hold':
      case 'hold':
        return OrderStatus.onHold;
      case 'returned':
        return OrderStatus.returned;
      case 'cancelled':
        return OrderStatus.cancelled;
      case 'billed':
      case 'converted_to_bill':
        return OrderStatus.convertedToBill;
      case 'pending':
      case 'order':
      case 'ordered':
      default:
        return OrderStatus.pending;
    }
  }
}

double _toDouble(dynamic val) {
  if (val == null) return 0.0;
  if (val is num) return val.toDouble();
  if (val is String) return double.tryParse(val) ?? 0.0;
  return 0.0;
}

int _toInt(dynamic val, {int defaultValue = 0}) {
  if (val == null) return defaultValue;
  if (val is int) return val;
  if (val is num) return val.toInt();
  if (val is String) return int.tryParse(val) ?? defaultValue;
  return defaultValue;
}

String formatOrderNumber(dynamic val) {
  if (val == null) return '';
  final raw = val.toString().trim();
  if (raw.isEmpty) return '';
  final clean = raw.replaceAll('#', '').trim();
  if (stampNumberPattern.hasMatch(clean)) return clean.toUpperCase();
  final match = RegExp(r'ORD.*?(\d+)', caseSensitive: false).firstMatch(clean);
  if (match != null) {
    return 'ORD${match.group(1)!}';
  }
  final stripped = clean.replaceAll('-', '').toUpperCase();
  if (stripped.startsWith('ORD')) return stripped;
  if (RegExp(r'^\d+$').hasMatch(stripped)) return 'ORD$stripped';
  return clean;
}

class SavedOrderItem {
  final int? productId;
  final String desc;
  final String sku;
  final int availableStock;
  final int qty;
  final double price;
  final double discountPercent;
  final double amount;

  SavedOrderItem({
    this.productId,
    required this.desc,
    this.sku = '',
    this.availableStock = 0,
    required this.qty,
    required this.price,
    this.discountPercent = 0.0,
    double? amount,
  }) : amount = amount ?? (price * qty * (1 - (discountPercent / 100)));

  Map<String, dynamic> toJson() => {
        'productId': productId,
        'product_id': productId,
        'desc': desc,
        'sku': sku,
        'availableStock': availableStock,
        'qty': qty,
        'price': price,
        'discountPercent': discountPercent,
        'amount': amount,
      };

  factory SavedOrderItem.fromJson(Map<String, dynamic> j) => SavedOrderItem(
        productId: _toInt(j['productId'] ?? j['product_id']),
        desc: j['desc'] ?? j['product_name'] ?? '',
        sku: j['sku'] ?? j['code'] ?? '',
        availableStock: _toInt(j['availableStock'] ?? j['available_stock']),
        qty: _toInt(j['qty'] ?? j['quantity'], defaultValue: 1),
        price: _toDouble(j['price'] ?? j['rate']),
        discountPercent: _toDouble(j['discountPercent'] ?? j['discount_percent']),
        amount: j['amount'] != null ? _toDouble(j['amount']) : null,
      );
}

/// One customer order — supports independent Order Status and Payment Status
/// engines matching NSYU Business Suite backend & web.
class SavedOrder {
  final int? id;
  final String orderNumber;
  final DateTime date;
  final DateTime? expectedDeliveryDate;
  final String customerId;
  final String customerName;
  final String customerPhone;
  final String customerAddress;
  final List<SavedOrderItem> items;
  final double subtotal;
  final double discountAmount;
  final double taxAmount;
  final double totalAmount;
  final String remarks;
  final int? convertedSaleId;
  final int? billedBillId;
  final DateTime? billedAt;
  final String channel;
  OrderStatus status;
  String paymentStatus;
  String paymentMethod;
  double paidAmount;
  double dueAmount;

  bool get isBilled =>
      status == OrderStatus.convertedToBill ||
      convertedSaleId != null ||
      billedBillId != null;

  /// Total unit quantity across line items (e.g. 1 unit, 13 units)
  int get totalUnits => items.fold<int>(0, (s, i) => s + i.qty);

  String get unitsLabel {
    final u = totalUnits > 0 ? totalUnits : items.length;
    return '$u ${u == 1 ? 'unit' : 'units'}';
  }

  String get paymentMethodLabel => PaymentMethodMaster.labelFor(paymentMethod);

  /// Formatted canonical display: e.g. ORD265436
  String get displayOrderNumber => formatOrderNumber(orderNumber.isNotEmpty ? orderNumber : id);

  SavedOrder({
    this.id,
    required this.orderNumber,
    required this.date,
    this.expectedDeliveryDate,
    this.customerId = '',
    required this.customerName,
    this.customerPhone = '',
    this.customerAddress = '',
    required this.items,
    double? subtotal,
    this.discountAmount = 0.0,
    this.taxAmount = 0.0,
    double? totalAmount,
    this.remarks = '',
    this.convertedSaleId,
    this.billedBillId,
    this.billedAt,
    this.channel = 'offline',
    this.status = OrderStatus.pending,
    this.paymentStatus = 'Unpaid',
    this.paymentMethod = 'cash',
    this.paidAmount = 0.0,
    double? dueAmount,
  })  : subtotal = subtotal ?? items.fold(0.0, (s, i) => s + (i.price * i.qty)),
        totalAmount = totalAmount ??
            items.fold(0.0, (s, i) => s + i.amount) -
                discountAmount +
                taxAmount,
        dueAmount = dueAmount ??
            ((totalAmount ??
                    (items.fold(0.0, (s, i) => s + i.amount) -
                        discountAmount +
                        taxAmount)) -
                paidAmount)
                .clamp(0.0, double.infinity);

  double get total => totalAmount;

  BillPdfData toPdfData() => BillPdfData(
        billNumber: orderNumber,
        date: date,
        customerName: customerName,
        customerPhone: customerPhone,
        customerAddress: customerAddress,
        items: items
            .map((i) => BillPdfLineData(desc: i.desc, qty: i.qty, price: i.price))
            .toList(),
        discount: discountAmount,
        tax: taxAmount,
        previousOutstanding: 0.0,
        paidAmount: paidAmount,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'orderNumber': orderNumber,
        'date': date.toIso8601String(),
        'expectedDeliveryDate': expectedDeliveryDate?.toIso8601String(),
        'customerId': customerId,
        'customerName': customerName,
        'customerPhone': customerPhone,
        'customerAddress': customerAddress,
        'items': items.map((i) => i.toJson()).toList(),
        'subtotal': subtotal,
        'discountAmount': discountAmount,
        'taxAmount': taxAmount,
        'totalAmount': totalAmount,
        'remarks': remarks,
        'convertedSaleId': convertedSaleId,
        'billedBillId': billedBillId,
        'billedAt': billedAt?.toIso8601String(),
        'channel': channel,
        'status': status.label,
        'paymentStatus': paymentStatus,
        'paymentMethod': paymentMethod,
        'paidAmount': paidAmount,
        'dueAmount': dueAmount,
      };

  factory SavedOrder.fromJson(Map<String, dynamic> j) {
    final total = _toDouble(j['totalAmount'] ?? j['total_amount']);
    final paid = _toDouble(j['paidAmount'] ?? j['paid_amount']);
    final rawDue = j['dueAmount'] ?? j['due_amount'];
    final due = rawDue != null ? _toDouble(rawDue) : (total - paid).clamp(0.0, double.infinity);
    final rawStatus = (j['order_status'] ?? j['status'] ?? 'pending').toString();
    final rawPayStatus = (j['payment_status'] ?? j['paymentStatus'])?.toString();
    final computedPayStatus = rawPayStatus != null && rawPayStatus.trim().isNotEmpty
        ? PaymentStatusCatalog.normalize(rawPayStatus)
        : (paid >= total && total > 0
            ? 'Paid'
            : (paid > 0 ? 'Partially Paid' : 'Unpaid'));
    final rawChannel = (j['channel'] ?? j['order_source'] ?? j['orderSource'] ?? 'offline').toString().toLowerCase();

    return SavedOrder(
      id: j['id'] is int ? j['id'] as int : int.tryParse(j['id']?.toString() ?? ''),
      orderNumber: j['orderNumber'] ?? j['order_number'] ?? '',
      date: DateTime.tryParse(j['date'] ?? j['order_date'] ?? '')?.toLocal() ?? DateTime.now(),
      expectedDeliveryDate: DateTime.tryParse(j['expectedDeliveryDate'] ?? j['expected_delivery_date'] ?? '')?.toLocal(),
      customerId: j['customerId']?.toString() ?? j['customer_id']?.toString() ?? '',
      customerName: (j['customer'] is Map ? j['customer']['name']?.toString() : null) ?? j['customerName'] ?? '',
      customerPhone: (j['customer'] is Map ? j['customer']['phone']?.toString() : null) ?? j['customerPhone'] ?? '',
      customerAddress: (j['customer'] is Map ? j['customer']['address']?.toString() : null) ?? j['customerAddress'] ?? '',
      items: ((j['items'] ?? []) as List)
          .map((e) => SavedOrderItem.fromJson(e as Map<String, dynamic>))
          .toList(),
      subtotal: j['subtotal'] != null ? _toDouble(j['subtotal']) : null,
      discountAmount: _toDouble(j['discountAmount'] ?? j['discount_amount']),
      taxAmount: _toDouble(j['taxAmount'] ?? j['tax_amount']),
      totalAmount: total,
      remarks: j['remarks'] ?? '',
      convertedSaleId: int.tryParse((j['convertedSaleId'] ?? j['converted_sale_id'])?.toString() ?? ''),
      billedBillId: int.tryParse((j['billedBillId'] ?? j['billed_bill_id'])?.toString() ?? ''),
      billedAt: DateTime.tryParse((j['billedAt'] ?? j['billed_at'])?.toString() ?? '')?.toLocal(),
      channel: rawChannel.contains('online') || rawChannel.contains('market') ? 'online' : 'offline',
      status: OrderStatusLabel.fromLabel(rawStatus),
      paymentStatus: computedPayStatus,
      paymentMethod: PaymentMethodMaster.normalizeCode((j['payment_method'] ?? j['paymentMethod'])?.toString()),
      paidAmount: paid,
      dueAmount: due,
    );
  }
}

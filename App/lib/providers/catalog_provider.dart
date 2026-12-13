import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/bill_item.dart';
import '../models/bill_pdf_data.dart';
import '../models/customer.dart';
import '../models/product.dart';
import '../models/saved_bill.dart';
import '../models/saved_order.dart';
import '../services/supabase_service.dart';
import '../utils/category_icon_helper.dart';

enum LoadStatus { idle, loading, loaded, error }

class CatalogProvider extends ChangeNotifier {
  final SupabaseService _supabaseService = SupabaseService();

  bool savingMargin = false;
  String? marginSaveError;

  bool savingProduct = false;
  String? productSaveError;

  List<Product> _allProducts = [];
  LoadStatus status = LoadStatus.idle;
  String errorMessage = '';

  String searchQuery = '';
  String? categoryFilter;
  bool showPrice = false; // hidden by default — toggle from Settings
  bool useLivePrice = false; // Counter (Selling Price) vs Online (Live Price)

  // ---- Bill state ----
  int _billCounter = 1;
  String billNumber = '';
  DateTime billDate = DateTime.now();
  String customerName = '';
  String customerPhone = '';
  Customer? selectedCustomer;
  double previousOutstanding = 0.0;
  bool isFetchingBalance = false;
  double billDiscount = 0.0;
  double billTax = 0.0;
  double paymentReceived = 0.0;
  String paymentMethod = 'cash';
  String paymentReference = '';
  DateTime paymentDate = DateTime.now();
  String paymentRemarks = '';
  final List<BillItem> billItems = [];

  // ---- Order state (built from Catalog exactly like a Bill, but tracked
  // Order -> Delivered instead of generating an invoice) ----
  int _orderCounter = 1;
  String orderNumber = '';
  DateTime orderDate = DateTime.now();
  String orderCustomerName = '';
  final List<BillItem> orderItems = [];

  static const _showPriceKey = 'nsyu_show_purchase_price';

  CatalogProvider() {
    billNumber = _generateBillNumber();
    orderNumber = _generateOrderNumber();
    _loadPreferences();
  }

  Future<void> _loadPreferences() async {
    try {
      await CategoryIconHelper.init();
      final prefs = await SharedPreferences.getInstance();
      showPrice = prefs.getBool(_showPriceKey) ?? false;
      notifyListeners();
    } catch (_) {}
  }

  int get totalProductCount => _allProducts.length;

  List<Product> get products => List.unmodifiable(_allProducts);

  List<String> get categories =>
      _allProducts.map((p) => p.category).toSet().toList();

  List<Product> get filteredProducts {
    return _allProducts.where((p) {
      final matchesQ = p.matchesQuery(searchQuery);
      final matchesCat = categoryFilter == null || categoryFilter == ''
          ? true
          : p.category == categoryFilter;
      return matchesQ && matchesCat;
    }).toList();
  }

  /// Filtered products grouped by category, preserving first-seen order.
  Map<String, List<Product>> get groupedFiltered {
    final grouped = <String, List<Product>>{};
    for (final p in filteredProducts) {
      grouped.putIfAbsent(p.category, () => []).add(p);
    }
    return grouped;
  }

  int get billCount => billItems.fold(0, (s, i) => s + i.qty);

  /// Current bill subtotal: sum of (item.price * item.qty)
  double get billSubtotal => billItems.fold(0, (s, i) => s + i.amount);

  /// Final Bill Total = Subtotal - Discount + Taxes
  double get finalBillTotal => (billSubtotal - billDiscount + billTax) < 0 ? 0 : (billSubtotal - billDiscount + billTax);

  /// Aliased for backward compatibility with existing views
  double get billTotal => finalBillTotal;

  /// Total Amount Payable = Previous Outstanding + Final Bill Total
  double get totalAmountPayable => previousOutstanding + finalBillTotal;

  /// Remaining Outstanding = Total Amount Payable - Payment Received
  double get remainingOutstanding => (totalAmountPayable - paymentReceived) < 0 ? 0 : (totalAmountPayable - paymentReceived);

  int get orderCount => orderItems.fold(0, (s, i) => s + i.qty);

  double get orderTotal => orderItems.fold(0, (s, i) => s + i.amount);

  int get totalCartCount => billItems.length + orderItems.length;
  int get totalCartQty => billItems.fold(0, (s, i) => s + i.qty) + orderItems.fold(0, (s, i) => s + i.qty);

  void addProductWithQty(Product p, int qty, {bool isOrder = false}) {
    if (qty <= 0) return;
    if (isOrder) {
      final existing = cartItemFor(p.code);
      if (existing != null) {
        existing.qty += qty;
      } else {
        final item = BillItem.fromProduct(p, useLivePrice: useLivePrice);
        item.qty = qty;
        orderItems.add(item);
      }
    } else {
      final existing = billItemFor(p.code);
      if (existing != null) {
        existing.qty += qty;
      } else {
        final item = BillItem.fromProduct(p, useLivePrice: useLivePrice);
        item.qty = qty;
        billItems.add(item);
      }
    }
    notifyListeners();
  }

  void addCatalogItemToCart(dynamic item, int qty, {bool isOrder = false}) {
    if (qty <= 0) return;
    final code = item.code.toString();
    final name = item.name.toString();
    final specs = item.specs.toString();
    final price = (item.slPrice as num).toDouble();
    final list = isOrder ? orderItems : billItems;
    final existingIndex = list.indexWhere((i) => i.code == code);
    if (existingIndex >= 0) {
      list[existingIndex].qty += qty;
    } else {
      list.add(BillItem(
        code: code,
        desc: name,
        spec: specs,
        price: price,
        qty: qty,
      ));
    }
    notifyListeners();
  }

  // ---- Automatic product refresh (owner sets the minutes in Shop Settings) ----
  Timer? _autoRefreshTimer;
  DateTime? _productsLoadedAt;
  bool _quietRefreshing = false;

  /// Minutes between automatic refreshes; 0 = off. Default 5.
  int autoRefreshMinutes = 5;

  /// When product details were last fetched (null until the first load).
  DateTime? get productsLoadedAt => _productsLoadedAt;

  void _startAutoRefresh() {
    _autoRefreshTimer ??= Timer.periodic(const Duration(minutes: 1), (_) => _autoRefreshTick());
    _loadAutoRefreshMinutes();
  }

  Future<void> _loadAutoRefreshMinutes() async {
    try {
      final s = await _supabaseService.fetchSettings();
      if (autoRefreshMinutes != s.productRefreshMinutes) {
        autoRefreshMinutes = s.productRefreshMinutes;
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> _autoRefreshTick() async {
    if (_quietRefreshing || status == LoadStatus.loading) return;
    // Offline: try again every minute so the list updates as soon as the
    // network is back, even when auto-refresh is off.
    if (productsOffline) {
      await refreshProductsQuietly();
      return;
    }
    if (autoRefreshMinutes <= 0) return;
    final last = _productsLoadedAt;
    if (last != null && DateTime.now().difference(last) < Duration(minutes: autoRefreshMinutes)) return;
    await refreshProductsQuietly();
  }

  /// Gets the latest product details without showing a loading screen.
  Future<void> refreshProductsQuietly() async {
    if (_quietRefreshing) return;
    _quietRefreshing = true;
    try {
      final fresh = await _supabaseService.fetchProducts().timeout(const Duration(seconds: 45));
      _allProducts = fresh;
      _productsLoadedAt = DateTime.now();
      productsOffline = false;
      notifyListeners();
      _saveProductsCache(fresh);
    } catch (e) {
      debugPrint('Auto refresh of products failed: $e');
      if (!productsOffline) {
        productsOffline = true;
        notifyListeners();
      }
    } finally {
      _quietRefreshing = false;
    }
    _loadAutoRefreshMinutes();
  }

  @override
  void dispose() {
    _autoRefreshTimer?.cancel();
    super.dispose();
  }

  // ---- Offline product cache ----
  static const _productsCacheKey = 'nsyu_products_cache_v1';
  static const _productsCacheTimeKey = 'nsyu_products_cache_time_v1';
  bool _triedProductsCache = false;

  /// True when the last fetch failed and the list shown is the saved copy.
  bool productsOffline = false;

  /// Shows the products saved on this device (if any) without waiting for
  /// the network. Returns true when cached products were loaded.
  Future<bool> _loadProductsCache() async {
    if (_triedProductsCache || _allProducts.isNotEmpty) return false;
    _triedProductsCache = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_productsCacheKey);
      if (raw == null || raw.isEmpty) return false;
      final list = (jsonDecode(raw) as List)
          .whereType<Map>()
          .map((m) {
            final json = Map<String, dynamic>.from(m);
            return Product.fromSupabase(json, index: json['sno'] is int ? json['sno'] as int : null);
          })
          .toList();
      if (list.isEmpty || _allProducts.isNotEmpty) return false;
      _allProducts = list;
      final ms = prefs.getInt(_productsCacheTimeKey);
      _productsLoadedAt = ms == null ? null : DateTime.fromMillisecondsSinceEpoch(ms);
      debugPrint('📦 Loaded ${list.length} products from the offline cache.');
      return true;
    } catch (e) {
      debugPrint('Could not read the product cache: $e');
      return false;
    }
  }

  Future<void> _saveProductsCache(List<Product> products) async {
    if (products.isEmpty) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_productsCacheKey, jsonEncode(products.map((p) => p.toCacheJson()).toList()));
      await prefs.setInt(_productsCacheTimeKey, DateTime.now().millisecondsSinceEpoch);
    } catch (e) {
      debugPrint('Could not save the product cache: $e');
    }
  }

  Future<void> loadProducts() async {
    if (status == LoadStatus.loading) return; // a load is already running
    if (_allProducts.isEmpty) {
      status = LoadStatus.loading;
      notifyListeners();
    }
    // Show the saved copy first, so the screens work offline and open fast.
    final fromCache = await _loadProductsCache();
    final hadProducts = _allProducts.isNotEmpty;
    status = hadProducts ? LoadStatus.loaded : LoadStatus.loading;
    notifyListeners();
    if (fromCache) _startAutoRefresh();
    try {
      debugPrint('🔄 Fetching catalog products from backend...');
      final fresh = await _supabaseService.fetchProducts().timeout(const Duration(seconds: 45));
      _allProducts = fresh;
      debugPrint('✅ Loaded ${_allProducts.length} catalog products.');
      status = LoadStatus.loaded;
      _productsLoadedAt = DateTime.now();
      productsOffline = false;
      _saveProductsCache(fresh);
    } catch (e) {
      errorMessage = e.toString();
      debugPrint('❌ Error loading products: $e');
      status = LoadStatus.loaded;
      productsOffline = true;
    }
    // Also retries every minute while offline.
    _startAutoRefresh();
    notifyListeners();
  }

  /// Changes where [product] is offered ("Show in"). Returns null on
  /// success, or an error message.
  Future<String?> setProductVisibility(Product product, String visibility) async {
    final id = product.id;
    if (id == null) return 'This product is not saved on the server yet';
    try {
      final saved = await _supabaseService.setProductVisibility(
        id,
        visibility,
        reactivate: visibility != 'hidden' && product.status == 'inactive',
      );
      final idx = _allProducts.indexWhere((p) => p.id == id);
      if (idx != -1) {
        _allProducts[idx] = _allProducts[idx].copyWith(
          visibility: saved['visibility'],
          status: (saved['status'] ?? '').isEmpty ? null : saved['status'],
        );
        notifyListeners();
        _saveProductsCache(_allProducts);
      }
      return null;
    } catch (e) {
      return e.toString().replaceFirst('Exception: ', '');
    }
  }

  /// Updates one product's Margin Price — writes it (and the recomputed
  /// Selling Price) back to the Supabase database, then updates the
  /// in-memory list so the change shows immediately without a full reload.
  /// Returns null on success, or an error message on failure.
  Future<String?> updateProductMarginPrice(Product product, double newMarginPrice) async {
    savingMargin = true;
    marginSaveError = null;
    notifyListeners();
    try {
      final newSelling = await _supabaseService.updateMarginPrice(
        productCode: product.code,
        purchase: product.purchase,
        newMarginPrice: newMarginPrice,
      );
      final idx = _allProducts.indexWhere((p) => p.code == product.code);
      if (idx != -1) {
        _allProducts[idx] = product.copyWith(
          marginPrice: newMarginPrice,
          sellingPrice: newSelling,
        );
        _saveProductsCache(_allProducts);
      }
      savingMargin = false;
      notifyListeners();
      return null;
    } catch (e) {
      savingMargin = false;
      marginSaveError = e.toString();
      notifyListeners();
      return marginSaveError;
    }
  }

  /// Adds a brand-new item to the catalog: writes it to Supabase PostgreSQL
  /// (via [SupabaseService.addProduct]) and, on success, inserts
  /// it into the in-memory list so it shows up immediately without a full
  /// reload. Returns null on success, or an error message on failure.
  Future<String?> addProduct({
    required String code,
    required String desc,
    String spec = '',
    String category = '',
    int? categoryId,
    int? subcategoryId,
    String? subcategory,
    String? brand,
    String? model,
    String? boxNumber,
    String? rackNumber,
    String? visibility,
    String unit = 'PCS',
    int pkg = 1,
    required double purchase,
    double marginPrice = 0,
    double? sellingPrice,
    double? livePrice,
    int stock = 0,
  }) async {
    savingProduct = true;
    productSaveError = null;
    notifyListeners();
    try {
      final resolvedSelling = sellingPrice ?? (purchase + marginPrice);
      final sno = await _supabaseService.addProduct(
        code: code,
        desc: desc,
        spec: spec,
        category: category,
        categoryId: categoryId,
        subcategoryId: subcategoryId,
        brand: brand,
        model: model,
        boxNumber: boxNumber,
        rackNumber: rackNumber,
        visibility: visibility,
        unit: unit,
        pkg: pkg,
        purchase: purchase,
        marginPrice: marginPrice,
        sellingPrice: resolvedSelling,
        livePrice: livePrice,
        stock: stock,
      );
      _allProducts.add(Product(
        sno: sno,
        code: code,
        desc: desc,
        spec: spec,
        pkg: pkg,
        category: category.isEmpty ? 'Other' : category,
        categoryId: categoryId,
        subcategoryId: subcategoryId,
        subcategory: subcategory,
        brand: brand,
        model: model,
        boxNumber: boxNumber,
        rackNumber: rackNumber,
        purchase: purchase,
        marginPrice: marginPrice,
        sellingPrice: resolvedSelling,
        livePrice: livePrice,
        stock: stock,
        visibility: visibility ?? 'both',
      ));
      _saveProductsCache(_allProducts);
      savingProduct = false;
      notifyListeners();
      return null;
    } catch (e) {
      savingProduct = false;
      productSaveError = e.toString();
      notifyListeners();
      return productSaveError;
    }
  }

  /// Shows a new stock number for one product right away (after it was saved).
  void setLocalStock(String code, int stock) {
    final idx = _allProducts.indexWhere((p) => p.code == code);
    if (idx == -1) return;
    _allProducts[idx] = _allProducts[idx].copyWith(stock: stock);
    notifyListeners();
    _saveProductsCache(_allProducts);
  }

  void setSearch(String q) {
    searchQuery = q;
    notifyListeners();
  }

  void setCategory(String? cat) {
    categoryFilter = cat;
    notifyListeners();
  }

  Future<void> toggleShowPrice(bool v) async {
    showPrice = v;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_showPriceKey, v);
    } catch (_) {}
  }

  void refreshCategories() {
    notifyListeners();
  }

  BillItem? billItemFor(String code) {
    for (final i in billItems) {
      if (i.code == code) return i;
    }
    return null;
  }

  void setUseLivePrice(bool live) {
    if (useLivePrice == live) return;
    useLivePrice = live;
    // Update prices of existing cart items to match the selected rate mode
    for (final p in _allProducts) {
      final item = cartItemFor(p.code);
      if (item != null) {
        item.price = live ? p.effectiveLivePrice : p.slPrice;
      }
    }
    notifyListeners();
  }

  double displayPriceFor(Product p) => useLivePrice ? p.effectiveLivePrice : p.slPrice;

  void addToBill(Product p) {
    final existing = billItemFor(p.code);
    if (existing != null) {
      existing.qty += 1;
    } else {
      billItems.add(BillItem.fromProduct(p, useLivePrice: useLivePrice));
    }
    notifyListeners();
  }

  void changeQty(String code, int delta) {
    final item = billItemFor(code);
    if (item == null) return;
    item.qty += delta;
    if (item.qty <= 0) {
      billItems.removeWhere((i) => i.code == code);
    }
    notifyListeners();
  }

  void updateItemPrice(String code, double newPrice) {
    final item = billItemFor(code) ?? orderItemFor(code);
    if (item == null) return;
    item.price = newPrice < 0 ? 0 : newPrice;
    notifyListeners();
  }

  void updateItemQty(String code, int newQty) {
    final item = billItemFor(code) ?? orderItemFor(code);
    if (item == null) return;
    if (newQty <= 0) {
      billItems.removeWhere((i) => i.code == code);
      orderItems.removeWhere((i) => i.code == code);
    } else {
      item.qty = newQty;
    }
    notifyListeners();
  }

  void removeItem(String code) {
    billItems.removeWhere((i) => i.code == code);
    orderItems.removeWhere((i) => i.code == code);
    notifyListeners();
  }

  void clearBill() {
    billItems.clear();
    paymentReceived = 0.0;
    billDiscount = 0.0;
    billTax = 0.0;
    paymentReference = '';
    paymentRemarks = '';
    notifyListeners();
  }

  bool isItemInCart(String code) => orderItemFor(code) != null || billItemFor(code) != null;

  /// The cart line for a product, wherever it was added from (one line per product).
  BillItem? cartItemFor(String code) => orderItemFor(code) ?? billItemFor(code);

  /// Quantity of a product in the cart (0 when not added).
  int cartQtyFor(String code) => cartItemFor(code)?.qty ?? 0;

  /// Everything in the cart: products added from Catalog and from Billing,
  /// one line per product, in the order they were added.
  List<BillItem> get cartItems {
    final seen = <String>{};
    final all = <BillItem>[];
    for (final i in [...orderItems, ...billItems]) {
      if (seen.add(i.code)) all.add(i);
    }
    return all;
  }

  /// Most of [p] that can go in the cart; null when there is no stock limit
  /// (stock not tracked or "Sell when stock is 0" shops with 0 stock).
  int? maxCartQtyFor(Product p) => p.stock > 0 ? p.stock : null;

  /// Sets [p]'s cart quantity exactly. 0 removes it from the cart.
  /// Returns an error message when the quantity is not allowed.
  String? setCartQty(Product p, int qty, {bool isOrder = true}) {
    if (qty < 0) return 'Enter a valid quantity';
    final max = maxCartQtyFor(p);
    if (max != null && qty > max) return 'Only $max of ${p.desc} in stock';
    final existing = cartItemFor(p.code);
    if (qty == 0) {
      if (existing == null) return null;
      billItems.removeWhere((i) => i.code == p.code);
      orderItems.removeWhere((i) => i.code == p.code);
    } else if (existing != null) {
      existing.qty = qty;
    } else {
      final item = BillItem.fromProduct(p, useLivePrice: useLivePrice)..qty = qty;
      (isOrder ? orderItems : billItems).add(item);
    }
    notifyListeners();
    return null;
  }

  /// Empties the whole cart (after a bill or order is saved, or "Clear cart").
  void clearCart() {
    orderItems.clear();
    billItems.clear();
    notifyListeners();
  }

  BillItem? orderItemFor(String code) {
    for (final i in orderItems) {
      if (i.code == code) return i;
    }
    return null;
  }

  void addToOrder(Product p, {int qty = 1}) {
    final existing = cartItemFor(p.code);
    if (existing != null) {
      existing.qty += qty;
    } else {
      final item = BillItem.fromProduct(p);
      item.qty = qty;
      orderItems.add(item);
    }
    notifyListeners();
  }

  void changeOrderQty(String code, int delta) {
    final item = orderItemFor(code);
    if (item == null) return;
    item.qty += delta;
    if (item.qty <= 0) {
      orderItems.removeWhere((i) => i.code == code);
    }
    notifyListeners();
  }

  void updateOrderItemQty(String code, int newQty) {
    final item = orderItemFor(code) ?? billItemFor(code);
    if (item == null) return;
    if (newQty <= 0) {
      orderItems.removeWhere((i) => i.code == code);
      billItems.removeWhere((i) => i.code == code);
    } else {
      item.qty = newQty;
    }
    notifyListeners();
  }

  void updateOrderItemPrice(String code, double newPrice) {
    final item = orderItemFor(code) ?? billItemFor(code);
    if (item == null) return;
    item.price = newPrice < 0 ? 0 : newPrice;
    notifyListeners();
  }

  void removeOrderItem(String code) {
    orderItems.removeWhere((i) => i.code == code);
    billItems.removeWhere((i) => i.code == code);
    notifyListeners();
  }

  void setOrderCustomerName(String name) {
    orderCustomerName = name.trim();
    notifyListeners();
  }

  void setOrderDate(DateTime date) {
    orderDate = date;
    notifyListeners();
  }

  /// Selects a customer and automatically retrieves their current outstanding balance
  /// from the authoritative database ledger.
  Future<void> selectCustomer(Customer c) async {
    selectedCustomer = c;
    customerName = c.name;
    customerPhone = c.mobile;
    previousOutstanding = c.currentBalance;
    isFetchingBalance = true;
    notifyListeners();

    try {
      final balance = await _supabaseService.fetchCustomerOutstanding(c.id);
      previousOutstanding = balance;
      selectedCustomer?.currentBalance = balance;
    } catch (_) {}

    isFetchingBalance = false;
    notifyListeners();
  }

  void updateCustomerInfo(Customer c) {
    if (selectedCustomer != null && selectedCustomer!.id == c.id) {
      selectedCustomer = c;
      customerName = c.name;
      customerPhone = c.mobile;
      notifyListeners();
    }
  }

  void setCustomerName(String name) {
    customerName = name.trim();
    if (selectedCustomer != null && selectedCustomer!.name != customerName) {
      selectedCustomer = null;
      previousOutstanding = 0.0;
    }
    notifyListeners();
  }

  void setBillDiscount(double discount) {
    billDiscount = discount < 0 ? 0 : discount;
    notifyListeners();
  }

  void setBillTax(double tax) {
    billTax = tax < 0 ? 0 : tax;
    notifyListeners();
  }

  void setPaymentReceived(double amount) {
    paymentReceived = amount < 0 ? 0 : amount;
    notifyListeners();
  }

  void setPaymentMethod(String method) {
    paymentMethod = method;
    notifyListeners();
  }

  void setPaymentReference(String ref) {
    paymentReference = ref.trim();
    notifyListeners();
  }

  void setPaymentDate(DateTime date) {
    paymentDate = date;
    notifyListeners();
  }

  void setPaymentRemarks(String remarks) {
    paymentRemarks = remarks.trim();
    notifyListeners();
  }

  void setBillDate(DateTime date) {
    billDate = date;
    notifyListeners();
  }

  /// Clears the current bill and starts a fresh one.
  void startNewBill() {
    _billCounter += 1;
    billNumber = _generateBillNumber();
    billDate = DateTime.now();
    customerName = '';
    customerPhone = '';
    selectedCustomer = null;
    previousOutstanding = 0.0;
    billDiscount = 0.0;
    billTax = 0.0;
    paymentReceived = 0.0;
    paymentMethod = 'cash';
    paymentReference = '';
    paymentDate = DateTime.now();
    paymentRemarks = '';
    isFetchingBalance = false;
    billItems.clear();
    notifyListeners();
  }

  /// Clears the current order cart and starts a fresh one, after the order
  /// has been placed.
  void startNewOrder() {
    _orderCounter += 1;
    orderNumber = _generateOrderNumber();
    orderDate = DateTime.now();
    orderCustomerName = '';
    orderItems.clear();
    notifyListeners();
  }

  /// Unique-ish bill number: INV<timestamp><counter>, e.g. INV261116174501
  String _generateBillNumber() {
    final now = DateTime.now();
    final stamp = '${now.year % 100}${_pad2(now.month)}${_pad2(now.day)}'
        '${_pad2(now.hour)}${_pad2(now.minute)}';
    return 'INV$stamp$_billCounter';
  }

  /// Same idea as [_generateBillNumber] but prefixed ORD for orders, e.g. ORD261116174501
  String _generateOrderNumber() {
    final now = DateTime.now();
    final stamp = '${now.year % 100}${_pad2(now.month)}${_pad2(now.day)}'
        '${_pad2(now.hour)}${_pad2(now.minute)}';
    return 'ORD$stamp$_orderCounter';
  }

  String _pad2(int n) => n.toString().padLeft(2, '0');

  /// Converts the current cart into the generic shape [BillPdfService]
  /// builds invoices from.
  BillPdfData toPdfData() => BillPdfData(
        billNumber: billNumber,
        date: billDate,
        customerName: customerName,
        customerPhone: customerPhone,
        customerShopName: selectedCustomer?.shopName ?? '',
        customerAddress: selectedCustomer?.address ?? '',
        items: billItems
            .map((i) => BillPdfLineData(desc: i.desc, qty: i.qty, price: i.price))
            .toList(),
        discount: billDiscount,
        tax: billTax,
        previousOutstanding: previousOutstanding,
        paidAmount: paymentReceived,
      );

  /// Converts the current cart into a [SavedBill] record ready to persist
  /// into bill history / ledger.
  SavedBill toSavedBill() => SavedBill(
        billNumber: billNumber,
        date: billDate,
        customerName: customerName,
        customerPhone: customerPhone,
        customerShopName: selectedCustomer?.shopName ?? '',
        customerAddress: selectedCustomer?.address ?? '',
        items: billItems
            .map((i) => SavedBillItem(
                  productId: i.productId,
                  sku: i.code,
                  desc: i.desc,
                  qty: i.qty,
                  price: i.price,
                ))
            .toList(),
        status: remainingOutstanding <= 0.005 && totalAmountPayable > 0
            ? BillStatus.paid
            : (paymentReceived > 0.005 ? BillStatus.partial : BillStatus.unpaid),
        paidAmount: paymentReceived,
        discount: billDiscount,
        tax: billTax,
        previousOutstanding: previousOutstanding,
      );

  /// Converts the current order cart into a [SavedOrder] record ready to
  /// persist into order history.
  SavedOrder toSavedOrder() => SavedOrder(
        orderNumber: orderNumber,
        date: orderDate,
        customerName: orderCustomerName,
        items: orderItems
            .map((i) => SavedOrderItem(
                  productId: i.productId,
                  sku: i.code,
                  desc: i.desc,
                  qty: i.qty,
                  price: i.price,
                ))
            .toList(),
        status: OrderStatus.pending,
      );
}

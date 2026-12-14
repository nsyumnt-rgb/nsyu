import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/customer_portal_service.dart';
import '../theme/app_theme.dart';

class CustomerPortalProvider extends ChangeNotifier {
  final CustomerPortalService _service = CustomerPortalService();

  Map<String, dynamic>? _customer;
  Map<String, dynamic>? _cart;
  Map<String, dynamic>? _dashboardData;
  List<Map<String, dynamic>> _orders = [];
  List<Map<String, dynamic>> _bills = [];
  List<Map<String, dynamic>> _payments = [];
  List<Map<String, dynamic>> _wishlist = [];
  Set<int> _wishlistIds = {};
  List<Map<String, dynamic>> _addresses = [];
  List<Map<String, dynamic>> _shops = [];
  List<Map<String, dynamic>> _recentlyViewed = [];
  Map<String, dynamic>? _policies;
  Map<String, dynamic>? _ledgerSummary;
  List<Map<String, dynamic>> _ledgerEntries = [];

  int? _pendingCategoryId;
  int? _pendingSubcategoryId;
  String? _pendingSearchQuery;
  String? _pendingSort;

  int _unreadNotifications = 0;
  bool _loading = false;
  String? _error;

  Map<String, dynamic>? get customer => _customer;
  Map<String, dynamic>? get cart => _cart;
  Map<String, dynamic>? get dashboardData => _dashboardData;
  List<Map<String, dynamic>> get orders => _orders;
  List<Map<String, dynamic>> get bills => _bills;
  List<Map<String, dynamic>> get payments => _payments;
  List<Map<String, dynamic>> get wishlist => _wishlist;
  Set<int> get wishlistIds => _wishlistIds;
  List<Map<String, dynamic>> get addresses => _addresses;
  List<Map<String, dynamic>> get shops => _shops;
  List<Map<String, dynamic>> get recentlyViewed => _recentlyViewed;
  Map<String, dynamic>? get policies => _policies;
  int? get pendingCategoryId => _pendingCategoryId;
  int? get pendingSubcategoryId => _pendingSubcategoryId;
  String? get pendingSearchQuery => _pendingSearchQuery;
  String? get pendingSort => _pendingSort;
  Map<String, dynamic>? get ledgerSummary => _ledgerSummary;
  List<Map<String, dynamic>> get ledgerEntries => _ledgerEntries;

  int get unreadNotifications => _unreadNotifications;
  bool get loading => _loading;
  String? get error => _error;
  int _selectedTabIndex = 0;
  int get selectedTabIndex => _selectedTabIndex;

  void switchTab(int index) {
    if (_selectedTabIndex != index) {
      _selectedTabIndex = index;
      notifyListeners();
    }
  }

  int get cartItemCount {
    if (_cart == null) return 0;
    final items = _cart!['items'] as List<dynamic>?;
    if (items == null) return 0;
    return items.fold<int>(0, (sum, it) => sum + parseInt(it['quantity']));
  }

  double get cartEstimatedTotal {
    if (_cart == null) return 0.0;
    return parseDouble(_cart!['estimatedTotal'] ?? _cart!['total']);
  }

  double get currentBalance {
    if (_customer == null) return 0.0;
    return parseDouble(_customer!['current_balance'] ?? _customer!['currentBalance'] ?? _customer!['balance']);
  }

  Future<void> init() async {
    await _service.init();
    _customer = _service.customerData;
    await _loadRecentlyViewed();
    notifyListeners();

    // Only a customer who actually signed in sees portal data — never a built-in account.
    if (_service.accessToken != null && _service.accessToken!.isNotEmpty) {
      await refreshAll();
    }
  }

  Future<void> _loadRecentlyViewed() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString('nsyu_portal_recently_viewed');
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw) as List<dynamic>;
        _recentlyViewed = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (_) {}
  }

  Future<void> recordRecentlyViewed(Map<String, dynamic> prod) async {
    final id = parseInt(prod['id']);
    if (id <= 0) return;
    _recentlyViewed.removeWhere((e) => parseInt(e['id']) == id);
    _recentlyViewed.insert(0, Map<String, dynamic>.from(prod));
    if (_recentlyViewed.length > 10) {
      _recentlyViewed = _recentlyViewed.sublist(0, 10);
    }
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('nsyu_portal_recently_viewed', jsonEncode(_recentlyViewed));
    } catch (_) {}
  }

  void openCatalogWith({int? categoryId, int? subcategoryId, String? search, String? sort}) {
    _pendingCategoryId = categoryId;
    _pendingSubcategoryId = subcategoryId;
    _pendingSearchQuery = search;
    _pendingSort = sort;
    _selectedTabIndex = 1;
    notifyListeners();
  }

  void clearPendingCatalogFilter() {
    _pendingCategoryId = null;
    _pendingSubcategoryId = null;
    _pendingSearchQuery = null;
    _pendingSort = null;
  }

  Future<void> refreshAll() async {
    _loading = true;
    notifyListeners();
    try {
      final results = await Future.wait([
        _service.getProfile().catchError((_) => _customer ?? {}),
        _service.getCart().catchError((_) => <String, dynamic>{}),
        _service.getUnreadNotificationCount().catchError((_) => 0),
        _service.getDashboard().catchError((_) => <String, dynamic>{}),
        _service.listOrders(limit: 20).catchError((_) => <Map<String, dynamic>>[]),
        _service.listBills(limit: 20).catchError((_) => <Map<String, dynamic>>[]),
        _service.listPayments().catchError((_) => <Map<String, dynamic>>[]),
        _service.getLedgerSummary().catchError((_) => <String, dynamic>{}),
        _service.listLedger(limit: 100).catchError((_) => <Map<String, dynamic>>[]),
        _service.getWishlist().catchError((_) => <Map<String, dynamic>>[]),
        _service.listAddresses().catchError((_) => <Map<String, dynamic>>[]),
        _service.getShopPolicies().catchError((_) => <String, dynamic>{}),
      ]);
      final custRes = results[0] as Map<String, dynamic>;
      final cartRes = results[1] as Map<String, dynamic>;
      final unreadRes = results[2] as int;
      final dashRes = results[3] as Map<String, dynamic>;
      final ordRes = results[4] as List<Map<String, dynamic>>;
      final billRes = results[5] as List<Map<String, dynamic>>;
      final payRes = results[6] as List<Map<String, dynamic>>;
      final ledSumRes = results[7] as Map<String, dynamic>;
      final ledEntRes = results[8] as List<Map<String, dynamic>>;
      final wishRes = results[9] as List<Map<String, dynamic>>;
      final addrRes = results[10] as List<Map<String, dynamic>>;
      final polRes = results[11] as Map<String, dynamic>;

      _dashboardData = dashRes;
      _cart = cartRes;
      _unreadNotifications = unreadRes;
      _orders = ordRes;
      _bills = billRes;
      _payments = payRes;
      if (ledSumRes.isNotEmpty) _ledgerSummary = ledSumRes;
      _ledgerEntries = ledEntRes;
      _wishlist = wishRes;
      _wishlistIds = wishRes.map((w) => parseInt(w['id'] ?? w['productId'])).where((id) => id > 0).toSet();
      _addresses = addrRes;
      if (polRes.isNotEmpty) _policies = polRes;

      if (custRes.isNotEmpty) {
        _customer = custRes;
      } else if (_customer == null || _customer!.isEmpty) {
        _customer = {
          'name': dashRes['customerName'],
          'shopName': dashRes['shopName'],
          'phone': dashRes['mobileNumber'],
          'email': dashRes['email'],
          'address': dashRes['address'],
          'currentBalance': dashRes['outstandingBalance'],
          'shop': dashRes['shop'],
        };
      }
      _error = null;
    } catch (e) {
      _error = e.toString();
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<void> refreshOrders() async {
    try {
      final list = await _service.listOrders(limit: 50);
      _orders = list;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshBills() async {
    try {
      final list = await _service.listBills(limit: 50);
      _bills = list;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshPayments() async {
    try {
      final list = await _service.listPayments();
      _payments = list;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshLedger({String? from, String? to}) async {
    try {
      final summary = await _service.getLedgerSummary();
      final entries = await _service.listLedger(from: from, to: to, limit: 100);
      if (summary.isNotEmpty) _ledgerSummary = summary;
      _ledgerEntries = entries;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshCart() async {
    try {
      _cart = await _service.getCart();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> setCartItem(int productId, int quantity) async {
    try {
      if (quantity <= 0) {
        _cart = await _service.removeCartItem(productId);
      } else {
        _cart = await _service.setCartItem(productId, quantity);
      }
      notifyListeners();
    } catch (e) {
      rethrow;
    }
  }

  Future<void> clearCart() async {
    await _service.clearCart();
    _cart = {'items': [], 'estimatedTotal': 0, 'subtotal': 0, 'taxAmount': 0, 'discountAmount': 0};
    notifyListeners();
  }

  Future<Map<String, dynamic>> placeOrder({
    required String clientRequestId,
    String? note,
    String? deliveryType,
    String? shippingAddress,
    int? addressId,
    Map<String, dynamic>? deliveryAddress,
    String? paymentMethod,
    String? couponCode,
    String? paymentReference,
    bool markPaid = false,
  }) async {
    final res = await _service.placeOrder(
      clientRequestId: clientRequestId,
      note: note,
      deliveryType: deliveryType,
      shippingAddress: shippingAddress,
      addressId: addressId,
      deliveryAddress: deliveryAddress,
      paymentMethod: paymentMethod,
      couponCode: couponCode,
      paymentReference: paymentReference,
      markPaid: markPaid,
    );
    _cart = {'items': [], 'estimatedTotal': 0, 'subtotal': 0, 'taxAmount': 0, 'discountAmount': 0};
    await refreshAll();
    return res;
  }

  bool isWishlisted(int productId) => _wishlistIds.contains(productId);

  Future<void> refreshWishlist() async {
    try {
      final list = await _service.getWishlist();
      _wishlist = list;
      _wishlistIds = list.map((w) => parseInt(w['id'] ?? w['productId'])).where((id) => id > 0).toSet();
      notifyListeners();
    } catch (_) {}
  }

  Future<bool> toggleWishlist(Map<String, dynamic> product) async {
    final id = parseInt(product['id'] ?? product['productId']);
    if (id <= 0) return false;
    final wasSaved = _wishlistIds.contains(id);
    if (wasSaved) {
      _wishlistIds.remove(id);
      _wishlist.removeWhere((w) => parseInt(w['id'] ?? w['productId']) == id);
      notifyListeners();
      try {
        await _service.removeFromWishlist(id);
      } catch (_) {
        await refreshWishlist();
      }
      return false;
    } else {
      _wishlistIds.add(id);
      notifyListeners();
      try {
        await _service.addToWishlist(id);
        await refreshWishlist();
      } catch (_) {
        _wishlistIds.remove(id);
        notifyListeners();
      }
      return true;
    }
  }

  Future<void> refreshAddresses() async {
    try {
      _addresses = await _service.listAddresses();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshShops() async {
    try {
      _shops = await _service.listShops();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> switchShop(int shopId) async {
    final res = await _service.switchShop(shopId);
    _customer = Map<String, dynamic>.from(res['customer'] as Map);
    _orders = [];
    _bills = [];
    _payments = [];
    _wishlist = [];
    _wishlistIds = {};
    _addresses = [];
    _cart = null;
    await refreshAll();
  }

  Future<void> updateProfile({String? name, String? email, String? address, String? gstin, String? whatsappNumber}) async {
    await _service.updateProfile(name: name, email: email, address: address, gstin: gstin, whatsappNumber: whatsappNumber);
    _customer = _service.customerData;
    notifyListeners();
  }

  int getItemQuantityInCart(int productId) {
    if (_cart == null) return 0;
    final items = _cart!['items'] as List<dynamic>?;
    if (items == null) return 0;
    for (final it in items) {
      final pId = parseInt(it['productId'] ?? it['product_id']);
      if (pId == productId) {
        return parseInt(it['quantity']);
      }
    }
    return 0;
  }

  void reset() {
    _customer = null;
    _cart = null;
    _dashboardData = null;
    _orders = [];
    _bills = [];
    _payments = [];
    _wishlist = [];
    _wishlistIds = {};
    _addresses = [];
    _shops = [];
    _recentlyViewed = [];
    _policies = null;
    _pendingCategoryId = null;
    _pendingSubcategoryId = null;
    _pendingSearchQuery = null;
    _pendingSort = null;
    _ledgerSummary = null;
    _ledgerEntries = [];
    _unreadNotifications = 0;
    _loading = false;
    _error = null;
    _selectedTabIndex = 0;
    notifyListeners();
  }
}


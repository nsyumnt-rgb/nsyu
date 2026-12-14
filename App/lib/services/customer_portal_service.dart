import 'dart:convert';
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../config/supabase_config.dart';

class CustomerPortalService {
  static final CustomerPortalService _instance = CustomerPortalService._internal();
  factory CustomerPortalService() => _instance;
  CustomerPortalService._internal();

  static const _prefCustomerTokenKey = 'nsyu_customer_access_token';
  static const _prefCustomerRefreshKey = 'nsyu_customer_refresh_token';
  static const _prefCustomerDataKey = 'nsyu_customer_data';

  String? _accessToken;
  String? _refreshToken;
  Map<String, dynamic>? _customerData;

  String? get accessToken => _accessToken;
  String? get refreshToken => _refreshToken;
  Map<String, dynamic>? get customerData => _customerData;

  String get _portalBaseUrl => '${SupabaseConfig.apiUrl}/customer-portal';

  Map<String, String> get _headers {
    final map = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (_accessToken != null && _accessToken!.isNotEmpty) {
      map['Authorization'] = 'Bearer $_accessToken';
    }
    return map;
  }

  bool _initialized = false;

  bool _isTokenExpired(String? token) {
    if (token == null || token.isEmpty) return true;
    try {
      final parts = token.split('.');
      if (parts.length != 3) return true;
      final payload = parts[1];
      final normalized = base64Url.normalize(payload);
      final decoded = utf8.decode(base64Url.decode(normalized));
      final map = jsonDecode(decoded) as Map<String, dynamic>;
      final exp = map['exp'];
      if (exp == null) return false;
      final expSeconds = exp is num ? exp.toInt() : int.tryParse(exp.toString()) ?? 0;
      final nowSeconds = DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000;
      return expSeconds <= (nowSeconds + 30);
    } catch (_) {
      return true;
    }
  }

  Future<bool> refreshTokens() async {
    if (_refreshToken == null || _refreshToken!.isEmpty) return false;
    try {
      final url = Uri.parse('$_portalBaseUrl/auth/refresh');
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
        body: jsonEncode({'refreshToken': _refreshToken}),
      );
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final data = body['data'] as Map<String, dynamic>;
        final newAccess = data['accessToken']?.toString() ?? '';
        final newRefresh = data['refreshToken']?.toString() ?? _refreshToken!;
        if (newAccess.isNotEmpty) {
          _accessToken = newAccess;
          _refreshToken = newRefresh;
          final prefs = await SharedPreferences.getInstance();
          await prefs.setString(_prefCustomerTokenKey, newAccess);
          await prefs.setString(_prefCustomerRefreshKey, newRefresh);
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  Future<void> ensureInitialized() async {
    if (!_initialized) {
      await init();
    }
    if (_accessToken == null || _accessToken!.isEmpty || _isTokenExpired(_accessToken)) {
      bool refreshed = false;
      if (_refreshToken != null && _refreshToken!.isNotEmpty) {
        refreshed = await refreshTokens();
      }
      // No silent sign-in with built-in credentials: if the session can't be
      // renewed, requests return 401 and the customer must log in again.
      if (!refreshed) {
        debugPrint('Customer session expired — login required');
      }
    }
  }

  Future<http.Response> authenticatedGet(Uri url) async {
    await ensureInitialized();
    var res = await http.get(url, headers: _headers);
    if (res.statusCode == 401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        res = await http.get(url, headers: _headers);
      }
    }
    return res;
  }

  Future<http.Response> authenticatedPost(Uri url, {Object? body}) async {
    await ensureInitialized();
    final bodyStr = body != null ? (body is String ? body : jsonEncode(body)) : null;
    var res = await http.post(url, headers: _headers, body: bodyStr);
    if (res.statusCode == 401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        res = await http.post(url, headers: _headers, body: bodyStr);
      }
    }
    return res;
  }

  Future<http.Response> authenticatedPatch(Uri url, {Object? body}) async {
    await ensureInitialized();
    final bodyStr = body != null ? (body is String ? body : jsonEncode(body)) : null;
    var res = await http.patch(url, headers: _headers, body: bodyStr);
    if (res.statusCode == 401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        res = await http.patch(url, headers: _headers, body: bodyStr);
      }
    }
    return res;
  }

  Future<http.Response> authenticatedPut(Uri url, {Object? body}) async {
    await ensureInitialized();
    final bodyStr = body != null ? (body is String ? body : jsonEncode(body)) : null;
    var res = await http.put(url, headers: _headers, body: bodyStr);
    if (res.statusCode == 401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        res = await http.put(url, headers: _headers, body: bodyStr);
      }
    }
    return res;
  }

  Future<http.Response> authenticatedDelete(Uri url) async {
    await ensureInitialized();
    var res = await http.delete(url, headers: _headers);
    if (res.statusCode == 401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        res = await http.delete(url, headers: _headers);
      }
    }
    return res;
  }

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _accessToken = prefs.getString(_prefCustomerTokenKey);
    _refreshToken = prefs.getString(_prefCustomerRefreshKey);
    final rawCust = prefs.getString(_prefCustomerDataKey);
    if (rawCust != null) {
      try {
        _customerData = jsonDecode(rawCust) as Map<String, dynamic>;
      } catch (_) {}
    }
    _initialized = true;
  }

  Future<void> _persistSession(String access, String refresh, Map<String, dynamic> customer) async {
    _accessToken = access;
    _refreshToken = refresh;
    _customerData = customer;
    _initialized = true;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefCustomerTokenKey, access);
    await prefs.setString(_prefCustomerRefreshKey, refresh);
    await prefs.setString(_prefCustomerDataKey, jsonEncode(customer));
  }

  Future<void> clearSession() async {
    _accessToken = null;
    _refreshToken = null;
    _customerData = null;
    _initialized = false;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_prefCustomerTokenKey);
    await prefs.remove(_prefCustomerRefreshKey);
    await prefs.remove(_prefCustomerDataKey);
  }

  /* ---------------- Auth ---------------- */
  Future<Map<String, dynamic>> loginWithPassword({
    required String identifier,
    required String password,
    String? shopCode,
  }) async {
    final effectiveId = identifier.trim();
    final isEmail = effectiveId.contains('@');
    final url = Uri.parse('$_portalBaseUrl/auth/login');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': effectiveId,
        if (isEmail) 'email': effectiveId else 'phone': effectiveId,
        'password': password.trim(),
        if (shopCode != null && shopCode.isNotEmpty) 'shopCode': shopCode.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      final payload = data['data'] as Map<String, dynamic>;
      await _persistSession(
        payload['accessToken'].toString(),
        payload['refreshToken'].toString(),
        payload['customer'] as Map<String, dynamic>,
      );
      return payload;
    }
    throw Exception(data['message'] ?? 'Login failed (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> forgotPassword({
    required String identifier,
    String? shopCode,
  }) async {
    final effectiveId = identifier.trim();
    final isEmail = effectiveId.contains('@');
    final url = Uri.parse('$_portalBaseUrl/auth/forgot-password');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': effectiveId,
        if (isEmail) 'email': effectiveId else 'phone': effectiveId,
        if (shopCode != null && shopCode.isNotEmpty) 'shopCode': shopCode.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data;
    }
    throw Exception(data['message'] ?? 'Password reset request failed (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> resetPassword({
    required String identifier,
    required String otp,
    required String newPassword,
    String? shopCode,
  }) async {
    final effectiveId = identifier.trim();
    final isEmail = effectiveId.contains('@');
    final url = Uri.parse('$_portalBaseUrl/auth/reset-password');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': effectiveId,
        if (isEmail) 'email': effectiveId else 'phone': effectiveId,
        'otp': otp.trim(),
        'newPassword': newPassword.trim(),
        if (shopCode != null && shopCode.isNotEmpty) 'shopCode': shopCode.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data;
    }
    throw Exception(data['message'] ?? 'Password reset failed (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> getDashboard() async {
    final url = Uri.parse('$_portalBaseUrl/dashboard');
    final res = await authenticatedGet(url);
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data['data'] as Map<String, dynamic>;
    }
    throw Exception(data['message'] ?? 'Failed to load dashboard (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> requestOtp({
    String? identifier,
    String? phone,
    String? shopCode,
  }) async {
    final effectiveId = (identifier ?? phone ?? '').trim();
    final isEmail = effectiveId.contains('@');
    final url = Uri.parse('$_portalBaseUrl/auth/request-otp');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': effectiveId,
        if (isEmail) 'email': effectiveId else 'phone': effectiveId,
        if (shopCode != null && shopCode.isNotEmpty) 'shopCode': shopCode.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data;
    }
    throw Exception(data['message'] ?? 'Failed to send OTP (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> verifyOtp({
    String? identifier,
    String? phone,
    required String otp,
    String? shopCode,
  }) async {
    final effectiveId = (identifier ?? phone ?? '').trim();
    final isEmail = effectiveId.contains('@');
    final url = Uri.parse('$_portalBaseUrl/auth/verify-otp');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': effectiveId,
        if (isEmail) 'email': effectiveId else 'phone': effectiveId,
        'otp': otp.trim(),
        if (shopCode != null && shopCode.isNotEmpty) 'shopCode': shopCode.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      final payload = data['data'] as Map<String, dynamic>;
      await _persistSession(
        payload['accessToken'].toString(),
        payload['refreshToken'].toString(),
        payload['customer'] as Map<String, dynamic>,
      );
      return payload;
    }
    throw Exception(data['message'] ?? 'Invalid OTP (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> register({
    required String shopCode,
    required String name,
    required String phone,
    String? email,
    String? password,
    String? address,
  }) async {
    final url = Uri.parse('$_portalBaseUrl/auth/register');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'shopCode': shopCode.trim(),
        'name': name.trim(),
        'phone': phone.trim(),
        if (email != null && email.isNotEmpty) 'email': email.trim(),
        if (password != null && password.isNotEmpty) 'password': password.trim(),
        if (address != null && address.isNotEmpty) 'address': address.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data;
    }
    throw Exception(data['message'] ?? 'Registration failed (HTTP ${res.statusCode})');
  }

  Future<void> logout() async {
    if (_refreshToken != null) {
      try {
        final url = Uri.parse('$_portalBaseUrl/auth/logout');
        await authenticatedPost(
          url,
          body: {'refreshToken': _refreshToken},
        );
      } catch (_) {}
    }
    await clearSession();
  }

  /* ---------------- Catalog ---------------- */
  Future<List<Map<String, dynamic>>> getCategories() async {
    final url = Uri.parse('$_portalBaseUrl/catalog/categories');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      return (data['data'] as List<dynamic>).map((e) => e as Map<String, dynamic>).toList();
    }
    return [];
  }

  Future<Map<String, dynamic>> getProducts({
    String? search,
    int? categoryId,
    int? subcategoryId,
    String? brand,
    String? model,
    String? availability,
    String? sort,
    double? minPrice,
    double? maxPrice,
    int page = 1,
    int limit = 20,
  }) async {
    final qParams = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      if (search != null && search.isNotEmpty) 'search': search,
      if (categoryId != null) 'categoryId': categoryId.toString(),
      if (subcategoryId != null) 'subcategoryId': subcategoryId.toString(),
      if (brand != null && brand.isNotEmpty) 'brand': brand,
      if (model != null && model.isNotEmpty) 'model': model,
      if (availability != null && availability.isNotEmpty) 'availability': availability,
      if (sort != null && sort.isNotEmpty) 'sort': sort,
      if (minPrice != null) 'minPrice': minPrice.toStringAsFixed(0),
      if (maxPrice != null) 'maxPrice': maxPrice.toStringAsFixed(0),
    };
    final url = Uri.parse('$_portalBaseUrl/catalog/products').replace(queryParameters: qParams);
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      return jsonDecode(res.body) as Map<String, dynamic>;
    }
    throw Exception('Failed to load catalog');
  }

  Future<Map<String, dynamic>> getProduct(int id) async {
    final url = Uri.parse('$_portalBaseUrl/catalog/products/$id');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    throw Exception('Product not found');
  }

  /* ---------------- Wishlist ---------------- */
  Future<List<Map<String, dynamic>>> getWishlist() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/wishlist'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => Map<String, dynamic>.from(e as Map)).toList() ?? [];
    }
    return [];
  }

  Future<void> addToWishlist(int productId) async {
    final res = await authenticatedPost(Uri.parse('$_portalBaseUrl/wishlist/$productId'));
    if (res.statusCode >= 400) {
      final body = jsonDecode(res.body);
      throw Exception(body['message'] ?? 'Failed to add to wishlist');
    }
  }

  Future<void> removeFromWishlist(int productId) async {
    final res = await authenticatedDelete(Uri.parse('$_portalBaseUrl/wishlist/$productId'));
    if (res.statusCode >= 400) {
      final body = jsonDecode(res.body);
      throw Exception(body['message'] ?? 'Failed to remove from wishlist');
    }
  }

  /* ---------------- Saved Addresses ---------------- */
  Future<List<Map<String, dynamic>>> listAddresses() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/addresses'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => Map<String, dynamic>.from(e as Map)).toList() ?? [];
    }
    return [];
  }

  Future<Map<String, dynamic>> createAddress(Map<String, dynamic> payload) async {
    final res = await authenticatedPost(Uri.parse('$_portalBaseUrl/addresses'), body: payload);
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(body['data'] as Map);
    }
    throw Exception(body['message'] ?? 'Failed to save address');
  }

  Future<Map<String, dynamic>> updateAddress(int id, Map<String, dynamic> payload) async {
    final res = await authenticatedPut(Uri.parse('$_portalBaseUrl/addresses/$id'), body: payload);
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(body['data'] as Map);
    }
    throw Exception(body['message'] ?? 'Failed to update address');
  }

  Future<void> deleteAddress(int id) async {
    final res = await authenticatedDelete(Uri.parse('$_portalBaseUrl/addresses/$id'));
    if (res.statusCode >= 400) {
      final body = jsonDecode(res.body);
      throw Exception(body['message'] ?? 'Failed to delete address');
    }
  }

  /* ---------------- Shops & Policies ---------------- */
  Future<List<Map<String, dynamic>>> listShops() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/shops'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => Map<String, dynamic>.from(e as Map)).toList() ?? [];
    }
    return [];
  }

  Future<Map<String, dynamic>> switchShop(int shopId) async {
    final res = await authenticatedPost(
      Uri.parse('$_portalBaseUrl/shops/switch'),
      body: {'shopId': shopId},
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['success'] == true) {
      final data = Map<String, dynamic>.from(body['data'] as Map);
      await _persistSession(
        data['accessToken'].toString(),
        data['refreshToken'].toString(),
        Map<String, dynamic>.from(data['customer'] as Map),
      );
      return data;
    }
    throw Exception(body['message'] ?? 'Failed to switch shop');
  }

  Future<Map<String, dynamic>> getShopPolicies() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/shop/policies'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    return {};
  }

  /* ---------------- Cart ---------------- */
  Future<Map<String, dynamic>> getCart() async {
    final url = Uri.parse('$_portalBaseUrl/cart');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    return {};
  }

  Future<Map<String, dynamic>> setCartItem(int productId, int quantity) async {
    final url = Uri.parse('$_portalBaseUrl/cart/items/$productId');
    final res = await authenticatedPut(
      url,
      body: {'quantity': quantity},
    );
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    final body = jsonDecode(res.body);
    throw Exception(body['message'] ?? 'Failed to update cart');
  }

  Future<Map<String, dynamic>> removeCartItem(int productId) async {
    final url = Uri.parse('$_portalBaseUrl/cart/items/$productId');
    final res = await authenticatedDelete(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    final body = jsonDecode(res.body);
    throw Exception(body['message'] ?? 'Failed to remove item');
  }

  Future<void> clearCart() async {
    final url = Uri.parse('$_portalBaseUrl/cart');
    await authenticatedDelete(url);
  }

  /* ---------------- Checkout & Orders ---------------- */
  Future<Map<String, dynamic>> getCheckoutOptions() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/checkout/options'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    return {};
  }

  Future<Map<String, dynamic>> applyCoupon({
    required String code,
    int? shopId,
    required double subtotal,
  }) async {
    final url = Uri.parse('${SupabaseConfig.apiUrl}/marketplace/coupons/apply');
    final res = await authenticatedPost(
      url,
      body: {
        'code': code.trim().toUpperCase(),
        if (shopId != null) 'shopId': shopId,
        'subtotal': subtotal,
      },
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['success'] == true) {
      return body;
    }
    throw Exception(body['message'] ?? 'Invalid coupon code');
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
    final url = Uri.parse('$_portalBaseUrl/orders');
    final res = await authenticatedPost(
      url,
      body: {
        'clientRequestId': clientRequestId,
        if (note != null && note.isNotEmpty) 'note': note.trim(),
        if (deliveryType != null) 'deliveryType': deliveryType,
        if (shippingAddress != null && shippingAddress.isNotEmpty) 'shippingAddress': shippingAddress.trim(),
        if (addressId != null) 'addressId': addressId,
        if (deliveryAddress != null) 'deliveryAddress': deliveryAddress,
        if (paymentMethod != null) 'paymentMethod': paymentMethod,
        if (couponCode != null && couponCode.isNotEmpty) 'couponCode': couponCode.trim().toUpperCase(),
        if (paymentReference != null && paymentReference.isNotEmpty) 'paymentReference': paymentReference.trim(),
        if (markPaid) 'markPaid': true,
      },
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return (data['data'] as Map<String, dynamic>?) ?? {};
    }
    throw Exception(data['message'] ?? 'Failed to place order');
  }

  Future<Map<String, dynamic>> payOrder(
    int orderId, {
    double? amount,
    required String paymentMethod,
    String? reference,
  }) async {
    final res = await authenticatedPost(
      Uri.parse('$_portalBaseUrl/orders/$orderId/pay'),
      body: {
        if (amount != null) 'amount': amount,
        'paymentMethod': paymentMethod,
        if (reference != null && reference.isNotEmpty) 'reference': reference.trim(),
      },
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['success'] == true) {
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    throw Exception(body['message'] ?? 'Payment failed');
  }

  Future<List<Map<String, dynamic>>> listOrders({String? status, int page = 1, int limit = 20}) async {
    final qParams = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      if (status != null && status.isNotEmpty && status != 'all') 'status': status,
    };
    final url = Uri.parse('$_portalBaseUrl/orders').replace(queryParameters: qParams);
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => e as Map<String, dynamic>).toList() ?? [];
    }
    return [];
  }

  Future<Map<String, dynamic>> getOrder(int id) async {
    final url = Uri.parse('$_portalBaseUrl/orders/$id');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    throw Exception('Order not found');
  }

  Future<void> cancelOrder(int id) async {
    final url = Uri.parse('$_portalBaseUrl/orders/$id/cancel');
    final res = await authenticatedPost(url);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final body = jsonDecode(res.body);
      throw Exception(body['message'] ?? 'Failed to cancel order');
    }
  }

  /* ---------------- Bills ---------------- */
  Future<List<Map<String, dynamic>>> listBills({String? status, int page = 1, int limit = 20}) async {
    final qParams = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      if (status != null && status.isNotEmpty && status != 'all') 'status': status,
    };
    final url = Uri.parse('$_portalBaseUrl/bills').replace(queryParameters: qParams);
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => e as Map<String, dynamic>).toList() ?? [];
    }
    return [];
  }

  Future<Map<String, dynamic>> getBill(int id) async {
    final url = Uri.parse('$_portalBaseUrl/bills/$id');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    throw Exception('Bill not found');
  }

  /* ---------------- Ledger ---------------- */
  Future<Map<String, dynamic>> getLedgerSummary() async {
    final url = Uri.parse('$_portalBaseUrl/ledger/summary');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      return (body['data'] as Map<String, dynamic>?) ?? {};
    }
    return {};
  }

  Future<List<Map<String, dynamic>>> listLedger({String? from, String? to, int page = 1, int limit = 20}) async {
    final qParams = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      if (from != null && from.isNotEmpty) 'from': from,
      if (to != null && to.isNotEmpty) 'to': to,
    };
    final url = Uri.parse('$_portalBaseUrl/ledger').replace(queryParameters: qParams);
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => e as Map<String, dynamic>).toList() ?? [];
    }
    return [];
  }

  Future<List<Map<String, dynamic>>> listPayments() async {
    final url = Uri.parse('$_portalBaseUrl/payments');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => e as Map<String, dynamic>).toList() ?? [];
    }
    return [];
  }

  /* ---------------- Notifications ---------------- */
  Future<int> getUnreadNotificationCount() async {
    try {
      final url = Uri.parse('$_portalBaseUrl/notifications/unread-count');
      final res = await authenticatedGet(url);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        return (body['count'] as num?)?.toInt() ?? 0;
      }
    } catch (_) {}
    return 0;
  }

  Future<List<Map<String, dynamic>>> listNotifications({bool unreadOnly = false}) async {
    final qParams = <String, String>{
      if (unreadOnly) 'unread': 'true',
    };
    final url = Uri.parse('$_portalBaseUrl/notifications').replace(queryParameters: qParams);
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => e as Map<String, dynamic>).toList() ?? [];
    }
    return [];
  }

  Future<void> markNotificationRead(int id) async {
    final url = Uri.parse('$_portalBaseUrl/notifications/$id/read');
    await authenticatedPatch(url);
  }

  Future<void> markAllNotificationsRead() async {
    final url = Uri.parse('$_portalBaseUrl/notifications/read-all');
    await authenticatedPost(url);
  }

  /* ---------------- Profile ---------------- */
  Future<Map<String, dynamic>> getProfile() async {
    final url = Uri.parse('$_portalBaseUrl/me');
    final res = await authenticatedGet(url);
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final cust = (body['data'] as Map<String, dynamic>?) ?? {};
      _customerData = cust;
      return cust;
    }
    throw Exception('Failed to load profile');
  }

  /// Saves the customer's own details. An empty string clears an optional field.
  /// Throws with the server's message when something is not accepted.
  Future<void> updateProfile({String? name, String? email, String? address, String? gstin, String? whatsappNumber}) async {
    final url = Uri.parse('$_portalBaseUrl/me');
    final res = await authenticatedPatch(
      url,
      body: {
        if (name != null) 'name': name.trim(),
        if (email != null) 'email': email.trim(),
        if (address != null) 'address': address.trim(),
        if (gstin != null) 'gstin': gstin.trim(),
        if (whatsappNumber != null) 'whatsappNumber': whatsappNumber.trim(),
      },
    );
    Map<String, dynamic> body = {};
    try {
      body = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {}
    if (res.statusCode != 200 || body['success'] == false) {
      throw Exception(body['message']?.toString() ?? 'Could not save your profile (HTTP ${res.statusCode})');
    }
    final saved = (body['data'] as Map<String, dynamic>?) ?? {};
    _customerData = {...?_customerData, ...saved};
  }

  /* ---------------- Support Tickets & Account Deletion ---------------- */
  Future<List<Map<String, dynamic>>> listTickets() async {
    final res = await authenticatedGet(Uri.parse('$_portalBaseUrl/tickets'));
    if (res.statusCode == 200) {
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final list = body['data'] as List<dynamic>?;
      return list?.map((e) => Map<String, dynamic>.from(e as Map)).toList() ?? [];
    }
    return [];
  }

  Future<Map<String, dynamic>> createTicket({
    required String subject,
    required String message,
    String category = 'general',
  }) async {
    final res = await authenticatedPost(
      Uri.parse('$_portalBaseUrl/tickets'),
      body: {'subject': subject.trim(), 'message': message.trim(), 'category': category},
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from((body['data'] as Map?) ?? {});
    }
    throw Exception(body['message'] ?? 'Failed to submit support ticket');
  }

  Future<void> deleteAccount({String? reason}) async {
    final url = Uri.parse('$_portalBaseUrl/me');
    await ensureInitialized();
    final res = await http.delete(
      url,
      headers: _headers,
      body: jsonEncode({if (reason != null && reason.isNotEmpty) 'reason': reason}),
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode < 200 || res.statusCode >= 300 || body['success'] == false) {
      throw Exception(body['message'] ?? 'Failed to delete account');
    }
    await clearSession();
  }
}


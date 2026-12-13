import 'dart:convert';
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../config/supabase_config.dart';
import '../models/app_settings.dart';
import '../models/customer.dart';
import '../models/product.dart';
import '../models/saved_bill.dart';
import '../models/saved_order.dart';
import '../models/saved_payment.dart';
import '../models/customer_ledger_entry.dart';
import '../models/visibility_settings.dart';
import 'package:http_parser/http_parser.dart';

/// Central Data Access Service replacing all Google Sheets & Excel operations
/// with the Supabase PostgreSQL database.
class SupabaseService {
  static final SupabaseService _instance = SupabaseService._internal();
  factory SupabaseService() => _instance;
  SupabaseService._internal();

  String? lastAuthError;

  Map<String, String> get _headers {
    final map = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (SupabaseConfig.authToken != null && SupabaseConfig.authToken!.isNotEmpty) {
      map['Authorization'] = 'Bearer ${SupabaseConfig.authToken}';
    }
    return map;
  }

  /// Checks health of the API server and its connection to Supabase PostgreSQL
  Future<Map<String, dynamic>> checkHealth() async {
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/health');
      final res = await http.get(url).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        return jsonDecode(res.body) as Map<String, dynamic>;
      }
      return {
        'success': false,
        'status': 'error',
        'message': 'HTTP ${res.statusCode}: ${res.body}',
      };
    } catch (e) {
      return {
        'success': false,
        'status': 'unreachable',
        'message': e.toString(),
      };
    }
  }

  /// Returns a usable access token for the signed-in staff/owner session.
  ///
  /// * With [mobile] + [password] (the login screen): signs in and stores both
  ///   tokens. A wrong password returns null — it never falls back to an older
  ///   session.
  /// * Without credentials: returns the current token, or (when [force] is set,
  ///   e.g. after a 401) renews it with the stored refresh token and re-selects
  ///   the active shop. It NEVER signs in with built-in credentials; if the
  ///   session can't be renewed it returns null and the user must log in again.
  Future<String?> ensureAuth({bool force = false, String? mobile, String? password}) async {
    final hasCredentials = (mobile?.trim().isNotEmpty ?? false) && (password?.trim().isNotEmpty ?? false);

    if (!hasCredentials) {
      if (!force && SupabaseConfig.authToken != null && SupabaseConfig.authToken!.isNotEmpty) {
        return SupabaseConfig.authToken;
      }
      return _renewSession();
    }

    lastAuthError = null;
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/auth/login');
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'email': mobile!.trim(), 'password': password!.trim()}),
      ).timeout(const Duration(seconds: 20));

      Map<String, dynamic>? body;
      try {
        body = jsonDecode(res.body) as Map<String, dynamic>?;
      } catch (_) {}

      if (res.statusCode == 200 && body != null) {
        final dataObj = body['data'] as Map<String, dynamic>?;
        final token = dataObj?['accessToken'] ?? body['token'];
        if (token != null) {
          final shopId = int.tryParse('${dataObj?['shop']?['id'] ?? ''}');
          final ownerId = int.tryParse('${dataObj?['owner']?['id'] ?? ''}');
          await SupabaseConfig.updateConfig(
            authToken: token.toString(),
            shopId: shopId,
            ownerId: ownerId,
          );
          await SupabaseConfig.setRefreshToken(dataObj?['refreshToken']?.toString());
          return token.toString();
        }
      }
      lastAuthError = body?['message']?.toString() ??
          body?['error']?.toString() ??
          'Login failed (HTTP ${res.statusCode}).';
    } catch (e) {
      debugPrint('Login request failed: $e');
      lastAuthError = 'Unable to reach server. Please check your connection.';
    }
    return null;
  }

  /// Renews the access token via /auth/refresh, then re-selects the saved shop
  /// (the refreshed token intentionally carries no shop context).
  Future<String?> _renewSession() async {
    final refresh = SupabaseConfig.refreshToken;
    if (refresh == null || refresh.isEmpty) return null;
    try {
      final res = await http.post(
        Uri.parse('${SupabaseConfig.apiUrl}/auth/refresh'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'refreshToken': refresh}),
      ).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) {
        if (res.statusCode == 401) await SupabaseConfig.clearAuth();
        return null;
      }
      final token = jsonDecode(res.body)['data']?['accessToken']?.toString();
      if (token == null) return null;
      await SupabaseConfig.updateConfig(authToken: token);

      final prefs = await SharedPreferences.getInstance();
      final isSuperAdmin = prefs.getBool('nsyu_is_super_admin') ?? false;
      if (isSuperAdmin || SupabaseConfig.shopId <= 0) {
        return token;
      }

      final switchRes = await http.post(
        Uri.parse('${SupabaseConfig.apiUrl}/shops/switch'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $token'},
        body: jsonEncode({'shopId': SupabaseConfig.shopId}),
      ).timeout(const Duration(seconds: 15));
      if (switchRes.statusCode == 200) {
        final shopToken = jsonDecode(switchRes.body)['data']?['accessToken']?.toString();
        if (shopToken != null) {
          await SupabaseConfig.updateConfig(authToken: shopToken);
          return shopToken;
        }
      }
      return token;
    } catch (e) {
      debugPrint('Session renewal failed: $e');
      return null;
    }
  }

  /// Registers a brand-new Business Owner account and provisions the initial store
  Future<Map<String, dynamic>> registerOwner({
    required String name,
    required String email,
    required String password,
    String? phone,
    String? shopName,
    String? shopCode,
    String? address,
  }) async {
    final url = Uri.parse('${SupabaseConfig.apiUrl}/auth/register');
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'name': name.trim(),
        'email': email.trim().toLowerCase(),
        'password': password.trim(),
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
        if (shopName != null && shopName.trim().isNotEmpty) 'shopName': shopName.trim(),
        if (shopCode != null && shopCode.trim().isNotEmpty) 'shopCode': shopCode.trim().toUpperCase(),
        if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      final dataObj = data['data'] as Map<String, dynamic>?;
      final token = dataObj?['accessToken'];
      if (token != null) {
        final shopId = int.tryParse('${dataObj?['shop']?['id'] ?? ''}');
        final ownerId = int.tryParse('${dataObj?['owner']?['id'] ?? ''}');
        await SupabaseConfig.updateConfig(
          authToken: token.toString(),
          shopId: shopId,
          ownerId: ownerId,
        );
        await SupabaseConfig.setRefreshToken(dataObj?['refreshToken']?.toString());
      }
      return data;
    }
    throw Exception(data['message'] ?? 'Business registration failed (HTTP ${res.statusCode})');
  }

  /// Signed-in API calls (refresh the session once on 401) for feature services.
  Future<http.Response> authedGet(Uri url) => _getWithRetry(url);
  Future<http.Response> authedPost(Uri url, Map<String, dynamic> body) => _postWithRetry(url, body);
  Future<http.Response> authedPut(Uri url, Map<String, dynamic> body) => _putWithRetry(url, body);
  Future<http.Response> authedPatch(Uri url, Map<String, dynamic> body) => _patchWithRetry(url, body);
  Future<http.Response> authedDelete(Uri url) => _deleteWithRetry(url);

  /// Signed-in multipart POST (form fields + one optional file), retried once on 401.
  Future<http.Response> authedMultipart(
    Uri url, {
    Map<String, String> fields = const {},
    String? fileField,
    String? filePath,
  }) async {
    Future<http.Response> send() async {
      final req = http.MultipartRequest('POST', url)..fields.addAll(fields);
      final h = Map<String, String>.from(_headers)..remove('Content-Type');
      req.headers.addAll(h);
      if (fileField != null && filePath != null) {
        req.files.add(await http.MultipartFile.fromPath(fileField, filePath, contentType: _imageType(filePath)));
      }
      return http.Response.fromStream(await req.send().timeout(const Duration(seconds: 60)));
    }

    await ensureAuth();
    var res = await send();
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await send();
    }
    return res;
  }

  static MediaType _imageType(String path) {
    final p = path.toLowerCase();
    if (p.endsWith('.png')) return MediaType('image', 'png');
    if (p.endsWith('.webp')) return MediaType('image', 'webp');
    if (p.endsWith('.gif')) return MediaType('image', 'gif');
    return MediaType('image', 'jpeg');
  }

  /// Khata entry: [type] is 'received' (customer paid) or 'give' (you gave).
  /// Optional photo from the camera or gallery. Returns the new balance.
  Future<double> addLedgerQuickEntry({
    required dynamic customerId,
    required String type,
    required double amount,
    String notes = '',
    required DateTime date,
    String? photoPath,
  }) async {
    final cleanId = int.tryParse(customerId.toString().replaceAll(RegExp(r'[^0-9]'), '')) ?? customerId;
    final res = await authedMultipart(
      Uri.parse('${SupabaseConfig.apiUrl}/ledger/$cleanId/entry'),
      fields: {
        'type': type,
        'amount': amount.toStringAsFixed(2),
        'notes': notes,
        'date': date.toUtc().toIso8601String(),
      },
      fileField: photoPath != null ? 'photo' : null,
      filePath: photoPath,
    );
    final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 300) {
      throw Exception(body['message'] ?? 'Could not save the entry');
    }
    return (body['currentBalance'] as num?)?.toDouble() ?? 0;
  }

  /// Changes a Received / Give entry (amount, notes, date). Returns the new balance.
  Future<double> editLedgerEntry(int entryId, {required double amount, String notes = '', required DateTime date}) async {
    final res = await _patchWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/ledger/entry/$entryId'), {
      'amount': amount.toStringAsFixed(2),
      'notes': notes,
      'date': date.toUtc().toIso8601String(),
    });
    final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 300) throw Exception(body['message'] ?? 'Could not update the entry');
    return (body['currentBalance'] as num?)?.toDouble() ?? 0;
  }

  /// Deletes a Received / Give entry. Owner only; needs the owner password.
  Future<double> deleteLedgerEntry(int entryId, String password) async {
    final res = await _postWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/ledger/entry/$entryId/delete'), {'password': password});
    final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 300) throw Exception(body['message'] ?? 'Could not delete the entry');
    return (body['currentBalance'] as num?)?.toDouble() ?? 0;
  }

  /// Removes the photo from a ledger entry.
  Future<void> removeLedgerPhoto(int entryId) async {
    final res = await _deleteWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/ledger/entry/$entryId/photo'));
    if (res.statusCode >= 300) {
      final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
      throw Exception(body['message'] ?? 'Could not remove the photo');
    }
  }

  /// Removes a product's cover photo ([currentUrl] if given, else the first one).
  /// Returns the next photo's URL, which becomes the cover, or null if none is left.
  Future<String?> removeProductPhoto(int productId, {String? currentUrl}) async {
    final res = await _getWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/products/$productId'));
    if (res.statusCode >= 300) throw Exception('Could not load the product photos');
    final data = (jsonDecode(res.body)['data'] ?? {}) as Map<String, dynamic>;
    final images = (data['images'] as List? ?? []).cast<Map<String, dynamic>>();
    if (images.isEmpty) return null;
    final target = images.firstWhere(
      (i) => currentUrl != null && currentUrl.isNotEmpty && i['url']?.toString() == currentUrl,
      orElse: () => images.firstWhere((i) => i['is_primary'] == true, orElse: () => images.first),
    );
    final del = await _deleteWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/products/images/${target['id']}'));
    if (del.statusCode >= 300) {
      final body = del.body.isNotEmpty ? jsonDecode(del.body) : {};
      throw Exception(body['message'] ?? 'Could not remove the photo');
    }
    final rest = images.where((i) => i['id'] != target['id']).toList();
    return rest.isEmpty ? null : rest.first['url']?.toString();
  }

  /// Uploads a photo for a product and makes it the cover photo.
  Future<void> uploadProductPhoto(int productId, String filePath) async {
    final res = await authedMultipart(
      Uri.parse('${SupabaseConfig.apiUrl}/products/$productId/images'),
      fileField: 'images',
      filePath: filePath,
    );
    final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 300) {
      throw Exception(body['message'] ?? 'Photo upload failed');
    }
    final list = body['data'];
    final imageId = list is List && list.isNotEmpty ? list.first['id'] : null;
    if (imageId != null) {
      await _putWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/products/images/$imageId/primary'), {});
    }
  }

  Future<http.Response> _getWithRetry(Uri url) async {
    await ensureAuth();
    var res = await http.get(url, headers: _headers);
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await http.get(url, headers: _headers);
    }
    return res;
  }

  Future<http.Response> _postWithRetry(Uri url, Map<String, dynamic> body) async {
    await ensureAuth();
    var res = await http.post(url, headers: _headers, body: jsonEncode(body));
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await http.post(url, headers: _headers, body: jsonEncode(body));
    }
    return res;
  }

  Future<http.Response> _putWithRetry(Uri url, Map<String, dynamic> body) async {
    await ensureAuth();
    var res = await http.put(url, headers: _headers, body: jsonEncode(body));
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await http.put(url, headers: _headers, body: jsonEncode(body));
    }
    return res;
  }

  Future<http.Response> _patchWithRetry(Uri url, [Map<String, dynamic>? body]) async {
    await ensureAuth();
    var res = await http.patch(url, headers: _headers, body: body != null ? jsonEncode(body) : null);
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await http.patch(url, headers: _headers, body: body != null ? jsonEncode(body) : null);
    }
    return res;
  }

  Future<http.Response> _deleteWithRetry(Uri url) async {
    await ensureAuth();
    var res = await http.delete(url, headers: _headers);
    if (res.statusCode == 401) {
      await ensureAuth(force: true);
      res = await http.delete(url, headers: _headers);
    }
    return res;
  }

  // =========================================================================
  // PRODUCTS & INVENTORY CRUD (Replaces SheetService & ProductWriteService)
  // =========================================================================

  /// Fetches the product catalog from Supabase PostgreSQL
  Future<List<Product>> fetchProducts() async {
    final url = Uri.parse('${SupabaseConfig.apiUrl}/products');
    final res = await _getWithRetry(url);

    if (res.statusCode != 200) {
      throw Exception('Failed to load products from Supabase (HTTP ${res.statusCode}): ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? (decoded is List ? decoded : []);
    final products = <Product>[];

    for (var i = 0; i < list.length; i++) {
      final item = list[i];
      if (item is Map<String, dynamic>) {
        products.add(Product.fromSupabase(item, index: i + 1));
      }
    }
    return products;
  }

  /// Updates a product's margin price and recomputed selling price in Supabase PostgreSQL
  Future<double> updateMarginPrice({
    required String productCode,
    required double purchase,
    required double newMarginPrice,
  }) async {
    await ensureAuth();
    final newSelling = purchase + newMarginPrice;

    // First resolve the product ID by SKU/Code
    final lookupUrl = Uri.parse('${SupabaseConfig.apiUrl}/products/${Uri.encodeComponent(productCode)}');
    final lookupRes = await http.get(lookupUrl, headers: _headers);

    int? productId;
    if (lookupRes.statusCode == 200) {
      final decoded = jsonDecode(lookupRes.body);
      productId = decoded['data']?['id'];
    }

    if (productId != null) {
      final updateUrl = Uri.parse('${SupabaseConfig.apiUrl}/products/$productId');
      final updateRes = await http.put(
        updateUrl,
        headers: _headers,
        body: jsonEncode({
          'purchase_price': purchase,
          'selling_price': newSelling,
          'mrp': newSelling,
        }),
      );
      if (updateRes.statusCode >= 300) {
        throw Exception('Could not update margin price in Supabase: ${updateRes.body}');
      }
    } else {
      throw Exception('Product with code "$productCode" not found in Supabase.');
    }

    return newSelling;
  }

  /// Adds a new product to Supabase PostgreSQL
  Future<int> addProduct({
    required String code,
    required String desc,
    String spec = '',
    String category = '',
    int? categoryId,
    int? subcategoryId,
    String? brand,
    String? model,
    String? boxNumber,
    String? rackNumber,
    String? visibility,
    String unit = 'PCS',
    int pkg = 1,
    required double purchase,
    double marginPrice = 0,
    required double sellingPrice,
    double? livePrice,
    int stock = 0,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/products');
    final cleanBrand = (brand != null && brand.trim().isNotEmpty)
        ? brand.trim()
        : (category.isNotEmpty ? category : 'NSYU');
    final attrs = <String, dynamic>{
      if (cleanBrand.isNotEmpty) 'company': cleanBrand,
      if (model != null && model.trim().isNotEmpty) 'model': model.trim(),
      if (boxNumber != null && boxNumber.trim().isNotEmpty) 'box': boxNumber.trim(),
      if (rackNumber != null && rackNumber.trim().isNotEmpty) 'rack': rackNumber.trim(),
    };
    final res = await http.post(
      url,
      headers: _headers,
      body: jsonEncode({
        'sku': code,
        'name': desc,
        'description': spec,
        if (categoryId != null) 'category_id': categoryId,
        if (subcategoryId != null) 'subcategory_id': subcategoryId,
        'brand': cleanBrand,
        'unit': unit,
        if (visibility != null && visibility.isNotEmpty) 'visibility': visibility,
        if (attrs.isNotEmpty) 'category_attributes': attrs,
        'purchase_price': purchase,
        'selling_price': sellingPrice,
        if (livePrice != null) 'live_price': livePrice,
        'mrp': sellingPrice > 0 ? sellingPrice : (purchase + marginPrice),
        'min_stock': pkg,
        'opening_stock': {'quantity': stock, 'shopId': SupabaseConfig.shopId},
      }),
    );

    if (res.statusCode >= 300) {
      throw Exception('Failed to add product to Supabase: ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    final id = decoded['data']?['id'];
    return (id is int) ? id : (int.tryParse(id?.toString() ?? '1') ?? 1);
  }

  /// Deactivates / deletes a product in Supabase PostgreSQL
  Future<void> deleteProduct(dynamic productId) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/products/$productId');
    final res = await http.delete(url, headers: _headers);
    if (res.statusCode >= 300) {
      throw Exception('Failed to delete product from Supabase: ${res.body}');
    }
  }

  // =========================================================================
  // CUSTOMERS CRUD (Replaces CustomerSheetService & CustomerStoreService)
  // =========================================================================

  /// Fetches the customer directory from Supabase PostgreSQL
  Future<List<Customer>> fetchCustomers() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/customers');
    final res = await http.get(url, headers: _headers);

    if (res.statusCode != 200) {
      throw Exception('Failed to load customers from Supabase (HTTP ${res.statusCode}): ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? (decoded is List ? decoded : []);
    final customers = <Customer>[];

    for (final item in list) {
      if (item is Map<String, dynamic>) {
        customers.add(Customer.fromSupabase(item));
      }
    }
    return customers;
  }

  /// Adds a new customer to Supabase PostgreSQL
  Future<Customer> addCustomer({
    required String name,
    required String mobile,
    String? shopName,
    String? email,
    String? password,
    String address = '',
    double openingBalance = 0.0,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/customers');
    final Map<String, dynamic> bodyMap = {
      'name': name.trim(),
      'phone': mobile.trim(),
      'mobile': mobile.trim(),
      'address': address.trim(),
      'opening_balance': openingBalance,
      'openingBalance': openingBalance,
    };
    if (shopName != null && shopName.trim().isNotEmpty) {
      bodyMap['shopName'] = shopName.trim();
      bodyMap['shop_name'] = shopName.trim();
    }
    if (email != null && email.trim().isNotEmpty) {
      bodyMap['email'] = email.trim();
    }
    if (password != null && password.trim().isNotEmpty) {
      bodyMap['password'] = password.trim();
    }

    final res = await http.post(
      url,
      headers: _headers,
      body: jsonEncode(bodyMap),
    );

    if (res.statusCode >= 300) {
      try {
        final errJson = jsonDecode(res.body);
        if (errJson is Map && errJson['message'] != null) {
          throw Exception(errJson['message']);
        }
      } catch (e) {
        if (e is! FormatException) rethrow;
      }
      throw Exception('Failed to create customer: ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    return Customer.fromSupabase(decoded['data'] ?? {});
  }

  /// Updates an existing customer in Supabase PostgreSQL
  Future<void> updateCustomer(
    Customer customer, {
    String? password,
  }) async {
    await ensureAuth();
    final id = int.tryParse(customer.id.replaceAll(RegExp(r'[^0-9]'), '')) ?? customer.id;
    final url = Uri.parse('${SupabaseConfig.apiUrl}/customers/$id');
    final res = await http.put(
      url,
      headers: _headers,
      body: jsonEncode({
        'name': customer.name.trim(),
        'shop_name': customer.shopName?.trim(),
        'phone': customer.mobile.trim(),
        'email': customer.email?.trim(),
        'address': customer.address.trim(),
        'opening_balance': customer.openingBalance,
        if (password != null && password.trim().isNotEmpty) 'password': password.trim(),
      }),
    );
    if (res.statusCode >= 300) {
      throw Exception('Failed to update customer in Supabase: ${res.body}');
    }
  }

  /// Records that a payment reminder was sent to this customer just now.
  Future<void> markCustomerReminded(String id) async {
    final numericId = int.tryParse(id.replaceAll(RegExp(r'[^0-9]'), '')) ?? id;
    final res = await _postWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/customers/$numericId/reminded'), {});
    if (res.statusCode >= 300) throw Exception('Could not save the reminder');
  }

  /// Deletes a customer in Supabase PostgreSQL
  Future<void> deleteCustomer(String id) async {
    await ensureAuth();
    final numericId = int.tryParse(id.replaceAll(RegExp(r'[^0-9]'), '')) ?? id;
    final url = Uri.parse('${SupabaseConfig.apiUrl}/customers/$numericId');
    final res = await http.delete(url, headers: _headers);
    if (res.statusCode >= 300) {
      throw Exception('Failed to delete customer in Supabase: ${res.body}');
    }
  }

  // =========================================================================
  // BILLS & INVOICES CRUD (Replaces BillsSheetService & BillsStoreService)
  // =========================================================================

  /// Fetches bills / sales invoices from Supabase PostgreSQL
  Future<List<SavedBill>> fetchBills() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/sales?limit=100');
    final res = await http.get(url, headers: _headers);

    if (res.statusCode != 200) {
      throw Exception('Failed to load bills from Supabase (HTTP ${res.statusCode}): ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? (decoded is List ? decoded : []);
    final bills = <SavedBill>[];

    for (final item in list) {
      if (item is Map<String, dynamic>) {
        bills.add(SavedBill.fromSupabase(item));
      }
    }
    return bills;
  }

  /// Creates a new sales bill in Supabase PostgreSQL with line items & ledger entry
  Future<SavedBill> createBill(
    SavedBill bill, {
    dynamic customerId,
    String paymentMethod = 'cash',
    double billDiscount = 0.0,
  }) async {
    int? resolvedCustomerId =
        customerId != null ? int.tryParse(customerId.toString().replaceAll(RegExp(r'[^0-9]'), '')) : null;

    if (resolvedCustomerId == null || resolvedCustomerId == 0) {
      // Find customer by name or mobile
      final cleanName = bill.customerName.trim();
      if (cleanName.isNotEmpty &&
          !cleanName.toLowerCase().contains('walk-in') &&
          !cleanName.toLowerCase().contains('walk_in')) {
        final customerRes = await _getWithRetry(
          Uri.parse('${SupabaseConfig.apiUrl}/customers?search=${Uri.encodeComponent(cleanName)}'),
        );
        if (customerRes.statusCode == 200) {
          final data = jsonDecode(customerRes.body);
          final List customers = data['data'] ?? [];
          if (customers.isNotEmpty) {
            resolvedCustomerId = customers.first['id'];
          }
        }
      }
    }

    // Resolve products to valid backend product IDs
    List<Product> prods = [];
    try {
      prods = await fetchProducts();
    } catch (_) {}

    final taxableBase = (bill.subtotal - bill.discount) > 0 ? (bill.subtotal - bill.discount) : bill.subtotal;
    final billLevelTaxPercent =
        (bill.tax > 0 && taxableBase > 0) ? double.parse(((bill.tax / taxableBase) * 100).toStringAsFixed(2)) : 0.0;

    final itemsPayload = bill.items.map((i) {
      int? pId = i.productId;
      if (pId == null || pId <= 0) {
        if (prods.isNotEmpty) {
          for (final p in prods) {
            if (p.code.trim().toLowerCase() == i.sku?.trim().toLowerCase() ||
                p.desc.trim().toLowerCase() == i.desc.trim().toLowerCase() ||
                p.code.trim().toLowerCase() == i.desc.trim().toLowerCase()) {
              pId = p.id;
              break;
            }
          }
          pId ??= prods.first.id;
        }
      }
      pId ??= 1;

      return {
        'productId': pId,
        'sku': i.sku,
        'name': i.desc,
        'quantity': i.qty,
        'rate': i.price,
        'discountPercent': i.discountPercent,
        'taxPercent': i.taxPercent > 0 ? i.taxPercent : billLevelTaxPercent,
      };
    }).toList();

    final clientRequestId = 'mob-${DateTime.now().millisecondsSinceEpoch}-${bill.billNumber}';
    final url = Uri.parse('${SupabaseConfig.apiUrl}/sales');
    final payload = <String, dynamic>{
      'shopId': SupabaseConfig.shopId,
      'items': itemsPayload,
      'billDiscount': billDiscount,
      'paymentMethod': paymentMethod.toLowerCase(),
      'paidAmount': bill.paidAmount,
      'notes': 'Created from Flutter App [req:$clientRequestId]',
      'clientRequestId': clientRequestId,
    };

    if (resolvedCustomerId != null && resolvedCustomerId > 0) {
      payload['customerId'] = resolvedCustomerId;
    } else {
      payload['customer'] = {
        'name': bill.customerName.trim().isNotEmpty ? bill.customerName.trim() : 'Walk-in Customer',
      };
    }

    final res = await _postWithRetry(url, payload);
    if (res.statusCode >= 300) {
      String errMsg = 'Failed to save bill on server (HTTP ${res.statusCode})';
      try {
        final errJson = jsonDecode(res.body);
        if (errJson['message'] != null) errMsg = errJson['message'].toString();
      } catch (_) {}
      debugPrint('❌ Error saving bill: $errMsg');
      throw Exception(errMsg);
    }

    final decoded = jsonDecode(res.body);
    final saleData = decoded['data'];
    if (saleData is Map<String, dynamic>) {
      final backendBill = SavedBill.fromSupabase(saleData);
      backendBill.pdfPath = bill.pdfPath;
      backendBill.imagePath = bill.imagePath;
      backendBill.previousOutstanding = bill.previousOutstanding;
      return backendBill;
    }

    throw Exception('Server returned invalid sale response');
  }

  /// Fetches authoritative live customer outstanding balance from backend ledger
  Future<double> fetchCustomerOutstanding(dynamic customerId) async {
    final cleanId = int.tryParse(customerId.toString().replaceAll(RegExp(r'[^0-9]'), '')) ?? customerId;
    final url = Uri.parse('${SupabaseConfig.apiUrl}/ledger/customer/$cleanId?allShops=true');
    final res = await _getWithRetry(url);
    if (res.statusCode == 200) {
      final decoded = jsonDecode(res.body);
      final currentBalance = decoded['data']?['currentBalance'];
      if (currentBalance != null) {
        return (currentBalance is num)
            ? currentBalance.toDouble()
            : (double.tryParse(currentBalance.toString()) ?? 0.0);
      }
    }
    return 0.0;
  }

  /// Fetches full chronological ledger for a customer with summary balances
  Future<Map<String, dynamic>> fetchCustomerLedger(dynamic customerId, {bool allShops = true}) async {
    final cleanId = int.tryParse(customerId.toString().replaceAll(RegExp(r'[^0-9]'), '')) ?? customerId;
    final url = Uri.parse('${SupabaseConfig.apiUrl}/ledger/customer/$cleanId?allShops=$allShops');
    final res = await _getWithRetry(url);
    if (res.statusCode != 200) {
      throw Exception('Failed to load ledger for customer $customerId (HTTP ${res.statusCode}): ${res.body}');
    }
    final decoded = jsonDecode(res.body);
    final data = decoded['data'] ?? {};
    final entriesRaw = (data['entries'] as List? ?? []);
    final entries = entriesRaw.whereType<Map<String, dynamic>>().map((e) => CustomerLedgerEntry.fromJson(e)).toList();

    return {
      'currentBalance': (data['currentBalance'] is num) ? (data['currentBalance'] as num).toDouble() : 0.0,
      'shopBalance': (data['shopBalance'] is num) ? (data['shopBalance'] as num).toDouble() : 0.0,
      'totalDebit': (data['totalDebit'] is num) ? (data['totalDebit'] as num).toDouble() : 0.0,
      'totalCredit': (data['totalCredit'] is num) ? (data['totalCredit'] as num).toDouble() : 0.0,
      'entries': entries,
    };
  }

  /// Fetches all customers with outstanding balances
  Future<List<Customer>> fetchOutstandingBalances() async {
    final url = Uri.parse('${SupabaseConfig.apiUrl}/ledger/outstanding');
    final res = await _getWithRetry(url);
    if (res.statusCode != 200) return [];
    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? [];
    return list.whereType<Map<String, dynamic>>().map((c) => Customer.fromSupabase(c)).toList();
  }

  /// Updates a bill status in Supabase PostgreSQL
  Future<void> updateBillStatus(String billNumber, BillStatus status, {double paidAmount = 0}) async {
    await ensureAuth();
    final statusStr = status == BillStatus.paid
        ? 'paid'
        : (status == BillStatus.cancelled
            ? 'cancelled'
            : (status == BillStatus.returned
                ? 'returned'
                : (status == BillStatus.partiallyReturned
                    ? 'partially_returned'
                    : (status == BillStatus.partial ? 'partially_paid' : 'unpaid'))));

    // 1. Try direct PUT using billNumber (backend updateSale supports invoice_number lookup)
    final putUrl = Uri.parse('${SupabaseConfig.apiUrl}/sales/${Uri.encodeComponent(billNumber)}');
    final res = await _putWithRetry(putUrl, {'status': statusStr, 'paidAmount': paidAmount});
    if (res.statusCode < 300) return;

    // 2. Fallback: Lookup by billNumber to get numeric id and PUT
    try {
      final lookupUrl = Uri.parse('${SupabaseConfig.apiUrl}/sales/${Uri.encodeComponent(billNumber)}');
      final lookupRes = await _getWithRetry(lookupUrl);
      if (lookupRes.statusCode == 200) {
        final saleId = jsonDecode(lookupRes.body)['data']?['id'];
        if (saleId != null) {
          await _putWithRetry(
            Uri.parse('${SupabaseConfig.apiUrl}/sales/$saleId'),
            {'status': statusStr, 'paidAmount': paidAmount},
          );
        }
      }
    } catch (e) {
      debugPrint('Warning: Fallback updateBillStatus failed: $e');
    }
  }

  // =========================================================================
  // PAYMENTS & LEDGER CRUD (Replaces PaymentsSheetService & PaymentsStoreService)
  // =========================================================================

  /// Fetches payment collection receipts from Supabase PostgreSQL
  Future<List<SavedPayment>> fetchPayments() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/payments');
    final res = await http.get(url, headers: _headers);

    if (res.statusCode != 200) {
      throw Exception('Failed to load payments from Supabase (HTTP ${res.statusCode}): ${res.body}');
    }

    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? (decoded is List ? decoded : []);
    final payments = <SavedPayment>[];

    for (final item in list) {
      if (item is Map<String, dynamic>) {
        payments.add(SavedPayment.fromSupabase(item));
      }
    }
    return payments;
  }

  /// Records a payment in Supabase PostgreSQL directly into the single customer ledger
  /// (and automatically allocates against unpaid sales on the backend)
  Future<bool> recordCustomerPayment({
    required dynamic customerId,
    required double amount,
    required String method,
    String? notes,
    String? invoiceNumber,
    String? idempotencyKey,
  }) async {
    await ensureAuth();
    final cleanId = int.tryParse(customerId.toString().replaceAll(RegExp(r'[^0-9]'), '')) ?? customerId;
    var cleanMethod = method.toLowerCase().trim().replaceAll(' ', '_');
    if (cleanMethod == 'online') cleanMethod = 'upi';
    final idemKey = (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
        ? idempotencyKey.trim()
        : 'cust-pay-$cleanId-${DateTime.now().microsecondsSinceEpoch}';

    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/ledger/payment');
      final body = jsonEncode({
        'shopId': SupabaseConfig.shopId,
        'customerId': cleanId,
        'amount': amount,
        'paymentMethod': cleanMethod,
        'method': cleanMethod,
        'notes': notes ?? 'Payment received',
        if (invoiceNumber != null && invoiceNumber.isNotEmpty) 'invoiceNumber': invoiceNumber,
        'idempotencyKey': idemKey,
      });
      final res = await http.post(
        url,
        headers: {..._headers, 'x-idempotency-key': idemKey},
        body: body,
      );
      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (e) {
      debugPrint('Error recording customer payment: $e');
      return false;
    }
  }

  Future<SavedPayment> recordPayment(
    SavedPayment payment, {
    String? idempotencyKey,
  }) async {
    await ensureAuth();
    String methodStr = payment.method.label.toLowerCase().replaceAll(' ', '_');
    if (methodStr == 'online') methodStr = 'upi';
    const allowedMethods = ['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other'];
    if (!allowedMethods.contains(methodStr)) methodStr = 'cash';

    int? custId = int.tryParse(payment.customerId.replaceAll(RegExp(r'[^0-9]'), ''));
    if (custId == null || custId == 0) {
      final cleanName = payment.customerName.trim();
      if (cleanName.isNotEmpty && !cleanName.toLowerCase().contains('walk-in')) {
        final cRes = await _getWithRetry(
          Uri.parse('${SupabaseConfig.apiUrl}/customers?search=${Uri.encodeComponent(cleanName)}'),
        );
        if (cRes.statusCode == 200) {
          final data = jsonDecode(cRes.body);
          final List list = data['data'] ?? [];
          if (list.isNotEmpty) custId = list.first['id'];
        }
      }
    }

    final idemKey = (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
        ? idempotencyKey.trim()
        : (payment.receiptNumber.isNotEmpty
            ? 'pay-${payment.receiptNumber}'
            : 'pay-${DateTime.now().microsecondsSinceEpoch}');

    final payload = <String, dynamic>{
      'shopId': SupabaseConfig.shopId,
      'customerId': custId,
      'amount': payment.amount,
      'type': 'sale_payment',
      'paymentMethod': methodStr,
      'method': methodStr,
      'referenceCode': payment.receiptNumber.isNotEmpty ? payment.receiptNumber : null,
      'transactionId': payment.transactionId,
      'paymentDate': payment.date.toIso8601String(),
      'notes': payment.remarks,
      'invoiceNumber': payment.billNumber.isNotEmpty ? payment.billNumber : null,
      'idempotencyKey': idemKey,
    };

    final reqHeaders = {..._headers, 'x-idempotency-key': idemKey};
    var res = await http.post(
      Uri.parse('${SupabaseConfig.apiUrl}/ledger/payment'),
      headers: reqHeaders,
      body: jsonEncode(payload),
    );
    if (res.statusCode == 404) {
      res = await http.post(
        Uri.parse('${SupabaseConfig.apiUrl}/payments'),
        headers: reqHeaders,
        body: jsonEncode(payload),
      );
    }
    if (res.statusCode >= 300) {
      String errMsg = 'Failed to record payment in ledger (${res.statusCode})';
      try {
        final errJson = jsonDecode(res.body);
        if (errJson['message'] != null) errMsg = errJson['message'].toString();
      } catch (_) {}
      debugPrint('⚠️ Notice: Could not sync payment to ledger (${res.statusCode}): ${res.body}');
      throw Exception(errMsg);
    }
    return payment;
  }

  // =========================================================================
  // ORDERS CRUD (Replaces OrdersSheetService & OrdersStoreService)
  // =========================================================================

  /// Fetches orders from Supabase PostgreSQL
  Future<List<SavedOrder>> fetchOrders() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders');
    final res = await http.get(url, headers: _headers);

    if (res.statusCode != 200) {
      throw Exception('Failed to load orders (HTTP ${res.statusCode})');
    }

    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? [];
    return list.whereType<Map<String, dynamic>>().map((item) => SavedOrder.fromJson(item)).toList();
  }

  /// Creates a new order in Supabase PostgreSQL
  Future<SavedOrder> createOrder(SavedOrder order) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders');
    final payload = {
      'orderNumber': order.orderNumber,
      'customerId': int.tryParse(order.customerId),
      'customer': {
        'name': order.customerName,
        'phone': order.customerPhone,
        'address': order.customerAddress,
      },
      'orderDate': order.date.toIso8601String(),
      'expectedDeliveryDate': order.expectedDeliveryDate?.toIso8601String(),
      'discountAmount': order.discountAmount,
      'taxPercent': 0,
      'remarks': order.remarks,
      'status': order.status.name,
      'items': order.items
          .map((i) => {
                'productId': i.productId,
                'productName': i.desc,
                'sku': i.sku,
                'availableStock': i.availableStock,
                'quantity': i.qty,
                'rate': i.price,
                'discountPercent': i.discountPercent,
              })
          .toList(),
    };

    final res = await http.post(url, headers: _headers, body: jsonEncode(payload));
    if (res.statusCode == 201 || res.statusCode == 200) {
      final data = jsonDecode(res.body)['data'];
      if (data != null && data is Map<String, dynamic>) {
        return SavedOrder.fromJson(data);
      }
    }
    return order;
  }

  /// Updates an order status and/or independent payment status in Supabase PostgreSQL
  Future<SavedOrder?> updateOrderStatus(
    dynamic orderIdOrNumber,
    OrderStatus? status, {
    String? paymentStatus,
    String? remarks,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders/$orderIdOrNumber/status');
    final body = <String, dynamic>{'force': true};
    if (status != null) {
      body['status'] = status.apiKey;
    }
    if (paymentStatus != null && paymentStatus.trim().isNotEmpty) {
      body['payment_status'] = paymentStatus.trim();
    }
    if (remarks != null && remarks.trim().isNotEmpty) {
      body['remarks'] = remarks.trim();
    }
    final res = await _putWithRetry(url, body);
    if (res.statusCode >= 300) {
      String errMsg = 'Failed to update order status (HTTP ${res.statusCode})';
      try {
        final errJson = jsonDecode(res.body);
        if (errJson['message'] != null) errMsg = errJson['message'].toString();
      } catch (_) {}
      debugPrint('⚠️ Warning: updateOrderStatus returned ${res.statusCode}: ${res.body}');
      throw Exception(errMsg);
    }
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map && decoded['data'] is Map<String, dynamic>) {
        return SavedOrder.fromJson(decoded['data'] as Map<String, dynamic>);
      }
    } catch (_) {}
    return null;
  }

  /// Records a payment transaction against an order (recomputes Paid / Partially Paid / Overpaid / Due cleanly on backend)
  Future<SavedOrder?> recordOrderPayment(
    dynamic orderIdOrNumber, {
    required double amount,
    String paymentMethod = 'cash',
    String? notes,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders/$orderIdOrNumber/payments');
    final res = await http.post(
      url,
      headers: _headers,
      body: jsonEncode({
        'amount': amount,
        'payment_method': paymentMethod,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      }),
    );
    Map<String, dynamic> decoded = {};
    try {
      decoded = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {}
    if (res.statusCode >= 300) {
      throw Exception(decoded['message']?.toString() ?? 'Failed to record order payment (HTTP ${res.statusCode})');
    }
    final data = decoded['data'];
    if (data is Map<String, dynamic>) {
      final orderMap = data['order'] is Map<String, dynamic> ? data['order'] as Map<String, dynamic> : data;
      return SavedOrder.fromJson(orderMap);
    }
    return null;
  }

  /// Atomically converts an order into a bill on Supabase PostgreSQL (strictly one-time).
  Future<Map<String, dynamic>> convertOrderToBill(
    dynamic orderIdOrNumber, {
    double? paidAmount,
    String paymentMethod = 'cash',
    String? notes,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders/$orderIdOrNumber/convert');
    final payload = <String, dynamic>{
      if (paidAmount != null) 'paidAmount': paidAmount,
      'paymentMethod': paymentMethod,
      if (notes != null && notes.isNotEmpty) 'notes': notes,
    };
    final res = await http.post(url, headers: _headers, body: jsonEncode(payload));
    Map<String, dynamic> decoded = {};
    try {
      decoded = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {}

    if (res.statusCode >= 300) {
      final msg = decoded['message']?.toString() ?? 'Failed to convert order to bill (HTTP ${res.statusCode})';
      throw Exception(msg);
    }

    final data = decoded['data'] is Map<String, dynamic> ? decoded['data'] as Map<String, dynamic> : decoded;
    final orderJson = data['order'] is Map<String, dynamic> ? data['order'] as Map<String, dynamic> : null;
    final billJson = data['bill'] is Map<String, dynamic>
        ? data['bill'] as Map<String, dynamic>
        : (data['sale'] is Map<String, dynamic> ? data['sale'] as Map<String, dynamic> : null);

    return {
      'order': orderJson != null ? SavedOrder.fromJson(orderJson) : null,
      'bill': billJson != null ? SavedBill.fromSupabase(billJson) : null,
    };
  }

  /// Marks an order converted to a bill to prevent duplicate billing
  Future<void> markOrderConverted(int orderId, int saleId) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/orders/$orderId/convert');
    final res = await http.post(url, headers: _headers, body: jsonEncode({'saleId': saleId}));
    if (res.statusCode >= 300) {
      String errMsg = 'Failed to mark order converted (HTTP ${res.statusCode})';
      try {
        final errJson = jsonDecode(res.body);
        if (errJson['message'] != null) errMsg = errJson['message'].toString();
      } catch (_) {}
      throw Exception(errMsg);
    }
  }

  // =========================================================================
  // SETTINGS (Replaces SettingsSheetService & SettingsStoreService)
  // =========================================================================

  /// Loads business profile & settings from Supabase PostgreSQL
  Future<AppSettings> fetchSettings() async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/${SupabaseConfig.shopId}');
      final res = await http.get(url, headers: _headers);

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body)['data'] ?? {};
        return AppSettings.fromJson(data);
      }
    } catch (_) {}
    return AppSettings();
  }

  /// Loads visibility & display preferences from Supabase PostgreSQL
  Future<VisibilitySettings> fetchVisibilitySettings() async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/settings/visibility');
      final res = await _getWithRetry(url);

      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final settingsMap = body['data']?['settings'] as Map<String, dynamic>?;
        if (settingsMap != null) {
          return VisibilitySettings.fromJson(settingsMap);
        }
      }
    } catch (_) {}
    return VisibilitySettings.defaults();
  }

  /// Updates visibility & display preferences in Supabase PostgreSQL
  Future<bool> updateVisibilitySettings(VisibilitySettings settings) async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/settings/visibility');
      final res = await http.put(
        url,
        headers: _headers,
        body: jsonEncode({'settings': settings.toJson()}),
      );
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Resets visibility & display preferences to default values
  Future<VisibilitySettings> resetVisibilitySettings() async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/settings/visibility/reset');
      final res = await http.post(url, headers: _headers);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final settingsMap = body['data']?['settings'] as Map<String, dynamic>?;
        if (settingsMap != null) {
          return VisibilitySettings.fromJson(settingsMap);
        }
      }
    } catch (_) {}
    return VisibilitySettings.defaults();
  }

  /// Retrieves the authenticated user profile and permissions
  Future<Map<String, dynamic>?> fetchCurrentUserProfile() async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/auth/me');
      final res = await _getWithRetry(url);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        return body['data'] as Map<String, dynamic>?;
      }
    } catch (_) {}
    return null;
  }

  /// Retrieves shop details by ID
  Future<Map<String, dynamic>?> fetchShopDetails(int shopId) async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/$shopId');
      final res = await _getWithRetry(url);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        return body['data'] as Map<String, dynamic>?;
      }
    } catch (_) {}
    return null;
  }

  /// Updates shop business details (Owner-only)
  Future<Map<String, dynamic>> updateShopDetails(int shopId, Map<String, dynamic> details) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/$shopId');
    final res = await _putWithRetry(url, details);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Failed to update shop (HTTP ${res.statusCode})');
    }
    final body = jsonDecode(res.body);
    return body['data'] as Map<String, dynamic>;
  }

  /// Lists all registered shops under the Owner's business
  Future<List<Map<String, dynamic>>> fetchShops() async {
    await ensureAuth();
    try {
      final url = Uri.parse('${SupabaseConfig.apiUrl}/shops');
      final res = await _getWithRetry(url);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final list = body['data'] as List<dynamic>? ?? [];
        return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (e) {
      debugPrint('[fetchShops] Error: $e');
    }
    return [];
  }

  /// Registers a brand new Shop / Branch in PostgreSQL
  Future<Map<String, dynamic>> registerShop({
    required String name,
    String? code,
    String? address,
    String? phone,
    String? email,
    String? logo,
    Map<String, dynamic>? settings,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/shops');
    final payload = <String, dynamic>{
      'name': name.trim(),
      if (code != null && code.trim().isNotEmpty) 'code': code.trim().toUpperCase(),
      if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
      if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
      if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
      if (logo != null && logo.trim().isNotEmpty) 'logo': logo.trim(),
      if (settings != null) 'settings': settings,
    };
    final res = await _postWithRetry(url, payload);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Failed to register shop (HTTP ${res.statusCode})');
    }
    final body = jsonDecode(res.body);
    return body['data'] as Map<String, dynamic>;
  }

  /// Switches active shop context and updates JWT access token
  Future<Map<String, dynamic>> switchShop(int targetShopId) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/switch');
    final res = await _postWithRetry(url, {'shopId': targetShopId});
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Failed to switch shop context (HTTP ${res.statusCode})');
    }
    final body = jsonDecode(res.body);
    final data = body['data'] as Map<String, dynamic>;
    if (data['accessToken'] != null) {
      await SupabaseConfig.updateConfig(
        authToken: data['accessToken'],
        shopId: targetShopId,
      );
    }
    return data;
  }

  /// Toggles shop status between active and inactive
  Future<Map<String, dynamic>> toggleShopStatus(int shopId) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/$shopId/status');
    final res = await _patchWithRetry(url);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Failed to toggle shop status (HTTP ${res.statusCode})');
    }
    final body = jsonDecode(res.body);
    return body['data'] as Map<String, dynamic>;
  }

  /// Deletes a shop if it has zero historical sales or ledger records
  Future<void> deleteShop(int shopId) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/shops/$shopId');
    final res = await _deleteWithRetry(url);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Failed to delete shop (HTTP ${res.statusCode})');
    }
  }

  /// Retrieves real persisted audit/activity logs
  Future<List<Map<String, dynamic>>> fetchActivityLogs({int? shopId, String? module, int limit = 50}) async {
    await ensureAuth();
    try {
      final queryParams = <String, String>{'limit': '$limit'};
      if (shopId != null) queryParams['shopId'] = '$shopId';
      if (module != null && module.isNotEmpty && module != 'All') queryParams['module'] = module.toLowerCase();

      final uri = Uri.parse('${SupabaseConfig.apiUrl}/activity').replace(queryParameters: queryParams);
      final res = await _getWithRetry(uri);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final List list = body['data'] ?? [];
        return list.whereType<Map<String, dynamic>>().toList();
      }
    } catch (_) {}
    return [];
  }

  /// Exports full database backup payload
  Future<Map<String, dynamic>> exportBackupData() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/backup');
    final res = await _getWithRetry(url);
    if (res.statusCode != 200) {
      throw Exception('Backup export failed (HTTP ${res.statusCode}): ${res.body}');
    }
    final body = jsonDecode(res.body);
    return body['data'] as Map<String, dynamic>;
  }

  /// Validates a backup payload before restoration
  Future<Map<String, dynamic>> validateBackupData(Map<String, dynamic> payload) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/backup/validate');
    final res = await _postWithRetry(url, payload);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Backup validation failed');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  /// Restores verified backup into database
  Future<Map<String, dynamic>> restoreBackupData(Map<String, dynamic> payload) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/backup/restore');
    final res = await _postWithRetry(url, payload);
    if (res.statusCode >= 300) {
      final err = jsonDecode(res.body);
      throw Exception(err['message'] ?? 'Backup restore failed');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  /// Sets where a product is offered ("Show in": both / marketplace / pos /
  /// hidden). Picking a visible option on a deactivated product re-activates
  /// it, as the website does. Returns the saved {visibility, status}.
  Future<Map<String, String>> setProductVisibility(int productId, String visibility, {bool reactivate = false}) async {
    await ensureAuth();
    final body = <String, dynamic>{'visibility': visibility};
    if (reactivate) body['status'] = 'active';
    final res = await _putWithRetry(Uri.parse('${SupabaseConfig.apiUrl}/products/$productId'), body);
    if (res.statusCode >= 300) {
      String msg = 'Could not change where this product shows';
      try {
        final m = jsonDecode(res.body)['message'];
        if (m != null && '$m'.isNotEmpty) msg = '$m';
      } catch (_) {}
      throw Exception(msg);
    }
    final data = (jsonDecode(res.body)['data'] as Map?) ?? const {};
    return {
      'visibility': data['visibility']?.toString() ?? visibility,
      'status': data['status']?.toString() ?? (reactivate ? 'active' : ''),
    };
  }

  /// Updates a product's full attributes (code, desc, category, subcategory, box, rack, company, model, prices, live price, visibility, status)
  Future<void> updateProductDetails({
    required String productCode,
    int? productId,
    String? newCode,
    String? name,
    String? description,
    String? category,
    int? categoryId,
    int? subcategoryId,
    bool clearSubcategory = false,
    String? brand,
    String? model,
    String? boxNumber,
    String? rackNumber,
    String? unit,
    double? purchasePrice,
    double? sellingPrice,
    double? livePrice,
    bool clearLivePrice = false,
    int? stock,
    String? visibility,
    String? status,
  }) async {
    await ensureAuth();
    int? resolvedId = productId;
    Map<String, dynamic> existingAttrs = {};

    final lookupUrl = Uri.parse('${SupabaseConfig.apiUrl}/products/${Uri.encodeComponent(productCode)}');
    final lookupRes = await _getWithRetry(lookupUrl);
    if (lookupRes.statusCode == 200) {
      final decoded = jsonDecode(lookupRes.body);
      final data = decoded['data'];
      if (data is Map<String, dynamic>) {
        resolvedId ??= data['id'] is int ? data['id'] as int : int.tryParse(data['id']?.toString() ?? '');
        if (data['category_attributes'] is Map) {
          existingAttrs = Map<String, dynamic>.from(data['category_attributes'] as Map);
        }
      }
    }

    if (resolvedId != null) {
      final body = <String, dynamic>{};
      if (newCode != null && newCode.isNotEmpty) body['sku'] = newCode;
      if (name != null && name.isNotEmpty) body['name'] = name;
      if (description != null) body['description'] = description;
      if (categoryId != null) body['category_id'] = categoryId;
      if (clearSubcategory) {
        body['subcategory_id'] = null;
      } else if (subcategoryId != null) {
        body['subcategory_id'] = subcategoryId;
      }
      if (brand != null) {
        body['brand'] = brand;
        if (brand.trim().isNotEmpty) {
          existingAttrs['company'] = brand.trim();
        } else {
          existingAttrs.remove('company');
        }
      } else if (category != null && category.isNotEmpty && existingAttrs['company'] == null) {
        body['brand'] = category;
      }
      if (model != null) {
        if (model.trim().isNotEmpty) {
          existingAttrs['model'] = model.trim();
        } else {
          existingAttrs.remove('model');
        }
      }
      if (boxNumber != null) {
        if (boxNumber.trim().isNotEmpty) {
          existingAttrs['box'] = boxNumber.trim();
        } else {
          existingAttrs.remove('box');
          existingAttrs.remove('box_number');
        }
      }
      if (rackNumber != null) {
        if (rackNumber.trim().isNotEmpty) {
          existingAttrs['rack'] = rackNumber.trim();
        } else {
          existingAttrs.remove('rack');
          existingAttrs.remove('rack_number');
        }
      }
      if (brand != null || model != null || boxNumber != null || rackNumber != null) {
        body['category_attributes'] = existingAttrs;
      }
      if (unit != null && unit.isNotEmpty) body['unit'] = unit;
      if (purchasePrice != null) body['purchase_price'] = purchasePrice;
      if (sellingPrice != null) {
        body['selling_price'] = sellingPrice;
        body['mrp'] = sellingPrice;
      }
      if (clearLivePrice) {
        body['live_price'] = null;
      } else if (livePrice != null) {
        body['live_price'] = livePrice;
      }
      if (visibility != null && visibility.isNotEmpty) body['visibility'] = visibility;
      if (status != null) body['status'] = status.toLowerCase();

      final updateUrl = Uri.parse('${SupabaseConfig.apiUrl}/products/$resolvedId');
      final updateRes = await _putWithRetry(updateUrl, body);
      if (updateRes.statusCode >= 300) {
        throw Exception('Failed to update product: ${updateRes.body}');
      }
    } else {
      throw Exception('Product with code "$productCode" not found.');
    }
  }

  // =========================================================================
  // EMPLOYEES & REPORTS (Direct Supabase API integration)
  // =========================================================================

  /// Fetches employees from Supabase backend
  Future<List<Map<String, dynamic>>> fetchEmployees() async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/employees');
    final res = await _getWithRetry(url);
    if (res.statusCode != 200) {
      throw Exception('Failed to load employees (HTTP ${res.statusCode}): ${res.body}');
    }
    final decoded = jsonDecode(res.body);
    final List list = decoded['data'] ?? [];
    return list.cast<Map<String, dynamic>>();
  }

  /// Adds a new employee in Supabase backend
  Future<Map<String, dynamic>> addEmployee({
    required String name,
    required String email,
    required String password,
    String? phone,
    String? role,
  }) async {
    await ensureAuth();
    final url = Uri.parse('${SupabaseConfig.apiUrl}/employees');
    final body = {
      'name': name,
      'email': email,
      'password': password,
      if (phone != null) 'phone': phone,
      if (role != null) 'role': role,
    };
    final res = await _postWithRetry(url, body);
    if (res.statusCode >= 300) {
      throw Exception('Failed to create employee (HTTP ${res.statusCode}): ${res.body}');
    }
    final decoded = jsonDecode(res.body);
    return decoded['data'] ?? {};
  }

  /// Fetches generic report data from Supabase backend
  Future<Map<String, dynamic>> fetchReport(String endpoint, {Map<String, String>? params}) async {
    await ensureAuth();
    final uri = Uri.parse('${SupabaseConfig.apiUrl}/reports/$endpoint').replace(queryParameters: params);
    final res = await _getWithRetry(uri);
    if (res.statusCode != 200) {
      throw Exception('Failed to load report (HTTP ${res.statusCode}): ${res.body}');
    }
    return jsonDecode(res.body);
  }

  /// GET any API path (e.g. '/reports/sales') with query params.
  Future<Map<String, dynamic>> fetchApi(String path, {Map<String, String>? params}) async {
    await ensureAuth();
    final uri =
        Uri.parse('${SupabaseConfig.apiUrl}$path').replace(queryParameters: (params?.isEmpty ?? true) ? null : params);
    final res = await _getWithRetry(uri);
    if (res.statusCode != 200) {
      throw Exception('Failed to load report (HTTP ${res.statusCode}): ${res.body}');
    }
    final decoded = jsonDecode(res.body);
    return decoded is Map<String, dynamic> ? decoded : {'data': decoded};
  }

  /* ---------------- Notifications ---------------- */

  /// Fetches unread notifications count for the authenticated staff/owner
  Future<int> getUnreadNotificationCount() async {
    try {
      await ensureAuth();
      final url = Uri.parse('${SupabaseConfig.apiUrl}/notifications/unread-count');
      final res = await _getWithRetry(url);
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        return (decoded['data']?['unreadCount'] as num?)?.toInt() ?? 0;
      }
    } catch (e) {
      debugPrint('Error getting unread notification count: $e');
    }
    return 0;
  }

  /// Lists notifications for the authenticated staff/owner
  Future<List<Map<String, dynamic>>> fetchNotifications({bool unreadOnly = false, int limit = 50}) async {
    try {
      await ensureAuth();
      final qParams = <String, String>{
        'limit': limit.toString(),
        if (unreadOnly) 'unreadOnly': 'true',
      };
      final url = Uri.parse('${SupabaseConfig.apiUrl}/notifications').replace(queryParameters: qParams);
      final res = await _getWithRetry(url);
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        final list = decoded['data']?['notifications'] as List?;
        if (list != null) {
          return list.map((item) => Map<String, dynamic>.from(item as Map)).toList();
        }
      }
    } catch (e) {
      debugPrint('Error fetching notifications: $e');
    }
    return [];
  }

  /// Marks a specific notification as read
  Future<bool> markNotificationRead(dynamic notificationId) async {
    try {
      await ensureAuth();
      final url = Uri.parse('${SupabaseConfig.apiUrl}/notifications/$notificationId/read');
      final res = await _postWithRetry(url, {});
      return res.statusCode == 200;
    } catch (e) {
      debugPrint('Error marking notification read: $e');
      return false;
    }
  }

  /// Marks all notifications for this user as read
  Future<bool> markAllNotificationsRead() async {
    try {
      await ensureAuth();
      final url = Uri.parse('${SupabaseConfig.apiUrl}/notifications/read-all');
      final res = await _postWithRetry(url, {});
      return res.statusCode == 200;
    } catch (e) {
      debugPrint('Error marking all notifications read: $e');
      return false;
    }
  }
}

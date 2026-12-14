// End-to-end live integration test covering the complete NSYU Customer Ordering App,
// Shop Owner Admin sync, and Super Admin flows against local SQLite server (`local_dev_server.ts`).
// Run with:
//   flutter test test/live_e2e_integration_test.dart --dart-define=LIVE_API_URL=http://127.0.0.1:5000/api
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'package:nsyu_catalog_app/config/supabase_config.dart';
import 'package:nsyu_catalog_app/models/saved_order.dart';
import 'package:nsyu_catalog_app/providers/auth_provider.dart';
import 'package:nsyu_catalog_app/services/admin_service.dart';
import 'package:nsyu_catalog_app/services/customer_portal_service.dart';
import 'package:nsyu_catalog_app/services/supabase_service.dart';

const _liveApiUrl = String.fromEnvironment('LIVE_API_URL');

class _AllowRealHttpOverrides extends HttpOverrides {}

void main() {
  if (_liveApiUrl.isEmpty) {
    test('live E2E skipped when LIVE_API_URL is not set', () {
      expect(_liveApiUrl, isEmpty);
    });
    return;
  }

  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    HttpOverrides.global = _AllowRealHttpOverrides();
    SharedPreferences.setMockInitialValues({
      'nsyu_supabase_api_url': _liveApiUrl,
    });
    await SupabaseConfig.updateConfig(apiUrl: _liveApiUrl);
  });

  test('Full E2E: Shop Owner, Customer Ordering App (all 14 workflows), and Super Admin', () async {
    await HttpOverrides.runWithHttpOverrides(() async {
      final auth = AuthProvider();
      await auth.load();

      // ── 0. Wrong credentials surface real server message ──
      final badLogin = await auth.login('owner@nsyu.test', 'WrongPass123');
      expect(badLogin, isFalse);
      expect(auth.lastError, isNotNull);

      // ── 1. Shop Owner login + product create with Company/Model/Box/Rack/Stock ──
      final ownerOk = await auth.login('owner@nsyu.test', 'Owner@12345');
      expect(ownerOk, isTrue, reason: 'Owner login failed: ${auth.lastError}');
      expect(auth.isLoggedIn, isTrue);
      expect(auth.isCustomer, isFalse);
      expect(auth.isSuperAdmin, isFalse);

      final supa = SupabaseService();
      final ts = DateTime.now().millisecondsSinceEpoch % 100000;
      final createdProductId = await supa.addProduct(
        code: 'E2E-$ts',
        desc: 'E2E Oppo 65W Charger',
        spec: 'Fast VOOC 65W USB-C Adapter',
        category: 'Chargers',
        brand: 'Oppo, Vivo',
        model: 'A15, Y20',
        boxNumber: 'B09',
        rackNumber: 'R03',
        purchase: 40,
        sellingPrice: 150,
        livePrice: 120,
        stock: 20,
        visibility: 'both',
      );
      expect(createdProductId, greaterThan(0));

      final shopCode = auth.shopCode;
      final shopId = auth.shopId;

      // Enable deductStockOnOrder & delivery charge in shop settings for stock reservation/reversal verification
      final settingsRes = await supa.authedPut(
        Uri.parse('$_liveApiUrl/shops/$shopId/settings'),
        {'deductStockOnOrder': true, 'allowNegativeStock': false, 'deliveryCharge': 40, 'freeDeliveryAbove': 500},
      );
      expect(settingsRes.statusCode, lessThan(300));

      await auth.logout();

      // ── 2. New Customer self-registration & duplicate prevention ──
      final portalSvc = CustomerPortalService();
      final randPhone = '98${(10000000 + ts).toString().padLeft(8, '0').substring(0, 8)}';
      final randEmail = 'e2ecust$ts@nsyu.test';

      await portalSvc.register(
        shopCode: shopCode,
        name: 'Test E2E Shopper',
        phone: randPhone,
        email: randEmail,
        password: 'Pass@${ts}9',
      );

      // Duplicate mobile registration within same shop must fail
      await expectLater(
        () => portalSvc.register(
          shopCode: shopCode,
          name: 'Duplicate Shopper',
          phone: randPhone,
          email: 'other$ts@nsyu.test',
          password: 'Pass@${ts}9',
        ),
        throwsException,
      );

      // Login with registered customer
      final custOk = await auth.loginAsCustomerWithPassword(
        identifier: randEmail,
        password: 'Pass@${ts}9',
        shopCode: shopCode,
      );
      expect(custOk, isTrue, reason: 'Customer login failed: ${auth.lastError}');
      expect(auth.isCustomer, isTrue);

      // ── 3. Cross-tenant / Unauthorized checks: customer token blocked on Owner & Admin endpoints ──
      final unauthOwnerRes = await http.get(
        Uri.parse('$_liveApiUrl/products'),
        headers: {'Authorization': 'Bearer ${portalSvc.accessToken}'},
      );
      expect(unauthOwnerRes.statusCode, anyOf(equals(401), equals(403)));
      final unauthAdminRes = await http.get(
        Uri.parse('$_liveApiUrl/admin/shops'),
        headers: {'Authorization': 'Bearer ${portalSvc.accessToken}'},
      );
      expect(unauthAdminRes.statusCode, anyOf(equals(401), equals(403)));

      // ── 4. Shop discovery, Categories/Subcategories, Search, Filter & Product Details ──
      final shopList = await portalSvc.listShops();
      expect(shopList, isNotEmpty);

      final cats = await portalSvc.getCategories();
      expect(cats, isNotEmpty);

      final catalogPage = await portalSvc.getProducts(search: 'E2E-$ts', availability: 'in_stock', sort: 'newest');
      final items = ((catalogPage['data'] ?? catalogPage['products']) as List).cast<Map<String, dynamic>>();
      expect(items, isNotEmpty);
      final pSummary = items.first;
      expect(pSummary.containsKey('purchase_price'), isFalse);
      expect(pSummary['brand'], 'Oppo, Vivo');

      final detail = await portalSvc.getProduct(createdProductId);
      expect(detail['sku'], 'E2E-$ts');
      expect(detail['compatibleModels'], containsAll(['A15', 'Y20']));
      expect(detail.containsKey('purchase_price'), isFalse);

      // ── 5. Wishlist Add / Fetch / Remove ──
      await portalSvc.addToWishlist(createdProductId);
      var wishlist = await portalSvc.getWishlist();
      expect(wishlist.any((w) => int.parse('${w['id']}') == createdProductId), isTrue);
      await portalSvc.removeFromWishlist(createdProductId);
      wishlist = await portalSvc.getWishlist();
      expect(wishlist.any((w) => int.parse('${w['id']}') == createdProductId), isFalse);

      // ── 6. Saved Addresses CRUD ──
      final addr = await portalSvc.createAddress({
        'label': 'Home',
        'contact_name': 'Test E2E Shopper',
        'contact_phone': randPhone,
        'house_building': '42B Green Park',
        'street_area': 'Station Road',
        'city': 'Jaipur',
        'state': 'Rajasthan',
        'pincode': '302001',
        'landmark': 'Near Metro',
        'is_default': true,
      });
      final addrId = int.parse('${addr['id']}');
      final addrList = await portalSvc.listAddresses();
      expect(addrList.any((a) => int.parse('${a['id']}') == addrId), isTrue);

      // ── 7. Out-of-stock / Excessive qty check + Cart + Checkout Options ──
      await portalSvc.setCartItem(createdProductId, 50); // available is 20, allowNegativeStock=false
      final opts = await portalSvc.getCheckoutOptions();
      expect((opts['deliveryMethods'] as List), isNotEmpty);
      expect((opts['paymentMethods'] as List), isNotEmpty);

      // Exceeding stock must be rejected when allowNegativeStock = false
      await expectLater(
        () => portalSvc.placeOrder(
          clientRequestId: 'fail-overstock-$ts',
          deliveryType: 'delivery',
          addressId: addrId,
          paymentMethod: 'cod',
        ),
        throwsException,
      );

      // Set valid quantity = 2, place order cleanly & verify idempotency
      await portalSvc.setCartItem(createdProductId, 2);
      final reqId = 'e2e-order-$ts';
      final placed1 = await portalSvc.placeOrder(
        clientRequestId: reqId,
        deliveryType: 'delivery',
        addressId: addrId,
        paymentMethod: 'cod',
        note: 'Ring bell once',
      );
      final orderId = int.parse('${placed1['id']}');
      expect(orderId, greaterThan(0));
      // subtotal = 120 * 2 = 240, deliveryCharge = 40 -> total = 280
      expect(double.parse('${placed1['total_amount']}'), 280.0);

      // Repeat with same clientRequestId -> must return same order (no duplicate)
      await portalSvc.setCartItem(createdProductId, 1);
      final placedDup = await portalSvc.placeOrder(
        clientRequestId: reqId,
        deliveryType: 'delivery',
        addressId: addrId,
        paymentMethod: 'cod',
      );
      expect(int.parse('${placedDup['id']}'), orderId);
      await portalSvc.clearCart();

      // Complete payment via /orders/:id/pay
      final paidOrder = await portalSvc.payOrder(orderId, amount: 280, paymentMethod: 'upi', reference: 'UTR$ts');
      expect(paidOrder['payment_status'], 'Paid');

      // Place a second order & cancel it to verify stock deduction & restoration
      await portalSvc.setCartItem(createdProductId, 3);
      final cancelTarget = await portalSvc.placeOrder(
        clientRequestId: 'e2e-cancel-$ts',
        deliveryType: 'pickup',
        paymentMethod: 'pay_at_store',
      );
      final cancelOrderId = int.parse('${cancelTarget['id']}');
      await portalSvc.cancelOrder(cancelOrderId);
      final cancelledDetail = await portalSvc.getOrder(cancelOrderId);
      expect(cancelledDetail['status'], 'cancelled');

      await auth.logout();

      // ── 8. Shop Owner Admin verifies Order + Stock = 18 (20 - 2) & advances Status ──
      expect(await auth.login('owner@nsyu.test', 'Owner@12345'), isTrue);
      final prodsAfter = await supa.fetchProducts();
      final pAfter = prodsAfter.firstWhere((p) => p.id == createdProductId);
      expect(pAfter.stock, 18); // 20 - 2 from paid order; 3 restored from cancelled order!

      final ownerOrders = await supa.fetchOrders();
      expect(ownerOrders.any((o) => o.id == orderId), isTrue);
      await supa.updateOrderStatus(orderId, OrderStatus.confirmed);
      await supa.updateOrderStatus(orderId, OrderStatus.processing);
      await supa.updateOrderStatus(orderId, OrderStatus.delivered);

      // Reset shop settings to defaults so other runs stay clean
      await supa.authedPut(
        Uri.parse('$_liveApiUrl/shops/$shopId/settings'),
        {'deductStockOnOrder': false, 'allowNegativeStock': true, 'deliveryCharge': 0},
      );
      await auth.logout();

      // ── 9. Customer sees Delivered status & deletes account cleanly ──
      expect(
        await auth.loginAsCustomerWithPassword(identifier: randEmail, password: 'Pass@${ts}9', shopCode: shopCode),
        isTrue,
      );
      final tracked = await portalSvc.getOrder(orderId);
      expect((tracked['order_status'] ?? tracked['status']).toString().toLowerCase(), 'delivered');

      final prevToken = portalSvc.accessToken!;
      await portalSvc.deleteAccount(reason: 'E2E Cleanup');
      await auth.logout();

      // Old token must be blocked immediately
      final postDeleteMe = await http.get(
        Uri.parse('$_liveApiUrl/customer-portal/me'),
        headers: {'Authorization': 'Bearer $prevToken'},
      );
      expect(postDeleteMe.statusCode, 401);

      // Logging in again must fail after deletion
      final reLogin = await auth.loginAsCustomerWithPassword(identifier: randEmail, password: 'Pass@${ts}9', shopCode: shopCode);
      expect(reLogin, isFalse);

      // ── 10. Super Admin Console APIs verified ──
      expect(await auth.login('admin@nsyu.test', 'Admin@12345'), isTrue);
      expect(auth.isSuperAdmin, isTrue);
      final adminSvc = AdminService();
      final dash = await adminSvc.getDashboard();
      expect(int.parse('${dash['total_shops']}'), greaterThanOrEqualTo(1));
      final shops = await adminSvc.getShops();
      expect(shops, isNotEmpty);

      final cat = await adminSvc.createCategory(name: 'E2ECat$ts', alias: 'EC$ts');
      final catId = int.parse('${cat['id']}');
      final sub = await adminSvc.createSubcategory(catId, name: 'E2ESub$ts');
      await adminSvc.deleteSubcategory(int.parse('${sub['id']}'));
      await adminSvc.deleteCategory(catId);
      await auth.logout();
    }, _AllowRealHttpOverrides());
  });
}

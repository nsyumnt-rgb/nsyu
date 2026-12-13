// End-to-end live integration test against local SQLite server (`api/scripts/local_dev_server.ts`).
// Run with:
//   flutter test test/live_e2e_integration_test.dart --dart-define=LIVE_API_URL=http://127.0.0.1:5000/api
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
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

  test('Full E2E: Shop Owner, Customer Portal, and Super Admin credentials', () async {
    await HttpOverrides.runWithHttpOverrides(() async {
    final auth = AuthProvider();
    await auth.load();

    // ── 0. Wrong credentials surface real server message ──
    final badLogin = await auth.login('owner@nsyu.test', 'WrongPass123');
    expect(badLogin, isFalse);
    expect(auth.lastError, isNotNull);
    expect(auth.lastError!.toLowerCase(), isNot(contains('null')));

    // ── 1. Shop Owner login + product create with Box/Rack/Company + Shop fetch ──
    final ownerOk = await auth.login('owner@nsyu.test', 'Owner@12345');
    expect(ownerOk, isTrue, reason: 'Owner login failed: ${auth.lastError}');
    expect(auth.isLoggedIn, isTrue);
    expect(auth.isCustomer, isFalse);
    expect(auth.isSuperAdmin, isFalse);
    expect(auth.shopCode, isNotEmpty);
    expect(SupabaseConfig.shopId, equals(auth.shopId));

    final supa = SupabaseService();
    final skuSuffix = DateTime.now().millisecondsSinceEpoch % 100000;
    final createdProductId = await supa.addProduct(
      code: 'E2E-$skuSuffix',
      desc: 'E2E Oppo Glass',
      category: 'Tempered Glass',
      brand: 'Oppo, Vivo',
      model: 'A15, Y20',
      boxNumber: 'B09',
      rackNumber: 'R03',
      purchase: 40,
      sellingPrice: 120,
      livePrice: 99,
      stock: 30,
      visibility: 'both',
    );
    expect(createdProductId, greaterThan(0));

    final ownerProducts = await supa.fetchProducts();
    final matchedOwnerProduct = ownerProducts.firstWhere((p) => p.id == createdProductId);
    expect(matchedOwnerProduct.brand, 'Oppo, Vivo');
    expect(matchedOwnerProduct.boxNumber, 'B09');
    expect(matchedOwnerProduct.rackNumber, 'R03');
    expect(matchedOwnerProduct.stock, 30);

    final shopCode = auth.shopCode;
    await auth.logout();
    expect(auth.isLoggedIn, isFalse);

    // ── 2. Customer Portal login + Catalog (Stock/Box/Rack/Company) + Cart + Order ──
    final custOk = await auth.loginAsCustomerWithPassword(
      identifier: 'customer@nsyu.test',
      password: 'Customer@12345',
      shopCode: shopCode,
    );
    expect(custOk, isTrue, reason: 'Customer login failed: ${auth.lastError}');
    expect(auth.isLoggedIn, isTrue);
    expect(auth.isCustomer, isTrue);
    expect(auth.isSuperAdmin, isFalse);

    final portalSvc = CustomerPortalService();
    final catList = await portalSvc.getCategories();
    expect(catList, isNotEmpty);

    final catalogPage = await portalSvc.getProducts(search: 'E2E-$skuSuffix');
    final rawList = (catalogPage['data'] ?? catalogPage['products'] ?? []) as List;
    final portalProducts = rawList.cast<Map<String, dynamic>>();
    expect(portalProducts, isNotEmpty);
    final pJson = portalProducts.first;
    expect(pJson['box_number'] ?? pJson['category_attributes']?['box'], 'B09');
    expect(pJson['rack_number'] ?? pJson['category_attributes']?['rack'], 'R03');
    expect(pJson['brand'] ?? pJson['category_attributes']?['company'], 'Oppo, Vivo');
    expect(pJson['inventory']?['inStock'], isTrue);

    await portalSvc.setCartItem(createdProductId, 2);
    final cartRes = await portalSvc.getCart();
    expect((cartRes['items'] as List), isNotEmpty);

    final placed = await portalSvc.placeOrder(
      clientRequestId: 'e2e-$skuSuffix',
      note: 'Leave at counter',
      deliveryType: 'pickup',
    );
    final orderId = int.parse('${placed['id']}');
    expect(orderId, greaterThan(0));

    final custOrders = await portalSvc.listOrders();
    expect(custOrders.any((o) => int.parse('${o['id']}') == orderId), isTrue);

    await portalSvc.getLedgerSummary();
    await portalSvc.listBills();

    await auth.logout();
    expect(auth.isLoggedIn, isFalse);
    expect(auth.isCustomer, isFalse);

    // ── 3. Shop Owner updates Customer Order status to processing -> verified ──
    expect(await auth.login('owner@nsyu.test', 'Owner@12345'), isTrue);
    final ownerOrders = await supa.fetchOrders();
    expect(ownerOrders.any((o) => o.id == orderId), isTrue);
    final updatedOrder = await supa.updateOrderStatus(orderId, OrderStatus.processing);
    expect(updatedOrder, isNotNull);
    await auth.logout();

    // Verify customer sees updated status
    expect(
      await auth.loginAsCustomerWithPassword(
        identifier: 'customer@nsyu.test',
        password: 'Customer@12345',
        shopCode: shopCode,
      ),
      isTrue,
    );
    final fetchedOrder = await portalSvc.getOrder(orderId);
    expect(
      (fetchedOrder['order_status'] ?? fetchedOrder['status']).toString().toLowerCase(),
      'processing',
    );
    await auth.logout();

    // ── 4. Super Admin login + Dashboard + Shops + Categories + Owners ──
    final adminOk = await auth.login('admin@nsyu.test', 'Admin@12345');
    expect(adminOk, isTrue, reason: 'Super Admin login failed: ${auth.lastError}');
    expect(auth.isLoggedIn, isTrue);
    expect(auth.isSuperAdmin, isTrue);
    expect(auth.isCustomer, isFalse);
    expect(auth.needsShopPick, isFalse);

    final adminSvc = AdminService();
    final dash = await adminSvc.getDashboard();
    expect(int.parse('${dash['total_shops']}'), greaterThanOrEqualTo(1));

    final shops = await adminSvc.getShops();
    expect(shops, isNotEmpty);

    final owners = await adminSvc.getOwners();
    expect(owners, isNotEmpty);

    final createdCat = await adminSvc.createCategory(name: 'AdminCat$skuSuffix', alias: 'AC$skuSuffix');
    final catId = int.parse('${createdCat['id']}');
    final createdSub = await adminSvc.createSubcategory(catId, name: 'AdminSub$skuSuffix');
    final subId = int.parse('${createdSub['id']}');

    final cats = await adminSvc.getCategories();
    expect(cats.any((c) => int.parse('${c['id']}') == catId), isTrue);

    await adminSvc.deleteSubcategory(subId);
    await adminSvc.deleteCategory(catId);

    final sent = await adminSvc.broadcastNotification(
      targetAudience: 'all_owners',
      title: 'E2E Notice',
      message: 'All systems nominal.',
    );
    expect(sent, greaterThanOrEqualTo(1));

    await auth.logout();
    expect(auth.isLoggedIn, isFalse);
    expect(auth.isSuperAdmin, isFalse);
    }, _AllowRealHttpOverrides());
  });
}

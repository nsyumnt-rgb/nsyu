import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:nsyu_catalog_app/models/product.dart';
import 'package:nsyu_catalog_app/providers/auth_provider.dart';
import 'package:nsyu_catalog_app/providers/customer_portal_provider.dart';
import 'package:nsyu_catalog_app/providers/visibility_provider.dart';
import 'package:nsyu_catalog_app/screens/admin/admin_shell_screen.dart';
import 'package:nsyu_catalog_app/screens/portal/customer_portal_shell.dart';
import 'package:nsyu_catalog_app/screens/portal/portal_order_confirmation_screen.dart';
import 'package:nsyu_catalog_app/screens/portal/portal_orders_screen.dart';
import 'package:nsyu_catalog_app/widgets/product_grid_card.dart';

class _FakeAuthProvider extends AuthProvider {
  _FakeAuthProvider({
    this.fakeIsCustomer = false,
    this.fakeIsSuperAdmin = false,
    this.fakeEmail = 'user@nsyu.test',
  });

  final bool fakeIsCustomer;
  final bool fakeIsSuperAdmin;
  final String fakeEmail;

  @override
  bool get isLoggedIn => true;

  @override
  bool get isCustomer => fakeIsCustomer;

  @override
  bool get isSuperAdmin => fakeIsSuperAdmin;

  @override
  int get shopId => 1;

  @override
  String get userEmail => fakeEmail;

  @override
  bool get needsShopPick => false;
}

class _FakePortalProvider extends CustomerPortalProvider {
  _FakePortalProvider(this._fakeOrders);
  final List<Map<String, dynamic>> _fakeOrders;

  @override
  List<Map<String, dynamic>> get orders => _fakeOrders;

  @override
  bool get loading => false;

  @override
  Future<void> refreshOrders() async {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('Product.fromSupabase parses Company, Model, Box, Rack, and Stock', () {
    final p = Product.fromSupabase({
      'id': 42,
      'sku': 'USB-101',
      'name': 'Fast Type-C Cable',
      'brand': 'Oppo, Vivo',
      'model': 'A15, Y20',
      'box_number': 'B01',
      'rack_number': 'R02',
      'selling_price': 149,
      'live_price': 129,
      'purchase_price': 85,
      'currentStock': 25,
      'category': {'name': 'Cables'},
    });

    expect(p.brand, 'Oppo, Vivo');
    expect(p.model, 'A15, Y20');
    expect(p.boxNumber, 'B01');
    expect(p.rackNumber, 'R02');
    expect(p.stock, 25);
    expect(p.livePrice, 129);
  });

  testWidgets('ProductGridCard renders Stock, Box, Rack, and Company metadata pills', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 190,
            height: ProductGridCard.extentFor(190),
            child: const ProductGridCard(
              name: 'Super Fast Charger 65W',
              spec: 'CHG-65 · Fast Charge',
              imageUrl: null,
              price: 499,
              stock: 18,
              company: 'Apple, Samsung',
              boxNumber: 'B12',
              rackNumber: 'R04',
              stockLabel: '18 left',
              stockOkOverride: true,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Apple, Samsung'), findsOneWidget);
    expect(find.text('Box B12'), findsOneWidget);
    expect(find.text('Rack R04'), findsOneWidget);
    expect(find.text('18 left'), findsOneWidget);
    expect(find.text('CHG-65 · Fast Charge'), findsOneWidget);
  });

  testWidgets('PortalOrdersScreen reads order_status and payment_status accurately', (tester) async {
    final fakeOrders = [
      {
        'id': 1,
        'order_number': 'ORD-0001',
        'status': 'confirmed',
        'order_status': 'ready_for_pickup',
        'payment_status': 'partially_paid',
        'total_amount': 1250,
        'createdAt': '2026-12-10T10:00:00.000Z',
        'items': [
          {'product_name': 'Cable', 'quantity': 2},
        ],
      },
      {
        'id': 2,
        'order_number': 'ORD-0002',
        'status': 'delivered',
        'order_status': 'dispatched',
        'payment_status': 'paid',
        'total_amount': 500,
        'createdAt': '2026-12-11T10:00:00.000Z',
        'items': [
          {'product_name': 'Charger', 'quantity': 1},
        ],
      },
    ];

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: _FakeAuthProvider(fakeIsCustomer: true)),
          ChangeNotifierProvider<CustomerPortalProvider>.value(value: _FakePortalProvider(fakeOrders)),
          ChangeNotifierProvider(create: (_) => VisibilityProvider()),
        ],
        child: const MaterialApp(home: PortalOrdersScreen()),
      ),
    );
    await tester.pump();

    expect(find.text('READY FOR PICKUP'), findsOneWidget);
    expect(find.text('PARTIALLY PAID'), findsOneWidget);
    expect(find.text('DISPATCHED'), findsOneWidget);
    expect(find.text('PAID'), findsOneWidget);

    // Filter to Processing -> includes ready_for_pickup and dispatched
    await tester.tap(find.text('Processing'));
    await tester.pump();
    expect(find.text('READY FOR PICKUP'), findsOneWidget);
    expect(find.text('DISPATCHED'), findsOneWidget);
  });

  testWidgets('AdminShellScreen mounts for Super Admin without layout exceptions', (tester) async {
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(
            value: _FakeAuthProvider(
              fakeIsSuperAdmin: true,
              fakeEmail: 'admin@nsyu.test',
            ),
          ),
        ],
        child: const MaterialApp(home: AdminShellScreen()),
      ),
    );
    await tester.pump();

    expect(find.text('NSYU Super Admin'), findsOneWidget);
    expect(find.text('admin@nsyu.test'), findsOneWidget);
    expect(find.text('Overview'), findsOneWidget);
    expect(find.text('Shops'), findsOneWidget);
    expect(find.text('Categories'), findsOneWidget);
    expect(find.text('Owners'), findsOneWidget);
  });

  testWidgets('CustomerPortalShell displays the 5 required navigation destinations', (tester) async {
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: _FakeAuthProvider(fakeIsCustomer: true)),
          ChangeNotifierProvider<CustomerPortalProvider>.value(value: _FakePortalProvider([])),
          ChangeNotifierProvider(create: (_) => VisibilityProvider()),
        ],
        child: const MaterialApp(home: CustomerPortalShell()),
      ),
    );
    await tester.pump();

    final navBar = find.byType(NavigationBar);
    expect(navBar, findsOneWidget);
    expect(find.descendant(of: navBar, matching: find.text('Home')), findsOneWidget);
    expect(find.descendant(of: navBar, matching: find.text('Categories')), findsOneWidget);
    expect(find.descendant(of: navBar, matching: find.text('My Orders')), findsOneWidget);
    expect(find.descendant(of: navBar, matching: find.text('Wishlist')), findsOneWidget);
    expect(find.descendant(of: navBar, matching: find.text('Account')), findsOneWidget);
  });

  testWidgets('PortalOrderConfirmationScreen renders order number, payment status, and CTAs', (tester) async {
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: _FakeAuthProvider(fakeIsCustomer: true)),
          ChangeNotifierProvider<CustomerPortalProvider>.value(value: _FakePortalProvider([])),
        ],
        child: const MaterialApp(
          home: PortalOrderConfirmationScreen(
            order: {
              'id': 77,
              'order_number': 'O261214001',
              'total_amount': 840,
              'payment_status': 'Paid',
              'order_type': 'Delivery',
              'shipping_address': '42B Green Park, Jaipur',
              'order_date': '2026-12-14T09:00:00.000Z',
            },
            deliveryCharge: 40,
            couponDiscount: 50,
            couponCode: 'SAVE50',
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('Order Confirmed!'), findsOneWidget);
    expect(find.text('PAID'), findsOneWidget);
    expect(find.text('View Order Details & Track'), findsOneWidget);
    expect(find.text('Continue Shopping'), findsOneWidget);
  });
}

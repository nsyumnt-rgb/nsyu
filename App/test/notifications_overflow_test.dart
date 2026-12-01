import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nsyu_catalog_app/providers/bills_provider.dart';
import 'package:nsyu_catalog_app/providers/notifications_provider.dart';
import 'package:nsyu_catalog_app/providers/orders_provider.dart';
import 'package:nsyu_catalog_app/screens/notifications_screen.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Notifications with many unread items must not overflow at phone width.
class _FakeNotifications extends NotificationsProvider {
  final List<Map<String, dynamic>> items;
  _FakeNotifications(this.items);

  @override
  List<Map<String, dynamic>> get notifications => items;
  @override
  int get unreadCount => items.where((n) => n['is_read'] != true).length;
  @override
  bool get loading => false;
  @override
  Future<void> loadNotifications({bool force = false}) async {}
  @override
  Future<void> fetchUnreadCount() async {}
}

Future<void> _loadFonts() async {
  final dir = '${Platform.environment['USERPROFILE']}/sdk/flutter/bin/cache/artifacts/material_fonts';
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final f in files) {
      final file = File('$dir/$f');
      if (file.existsSync()) loader.addFont(Future.value(ByteData.sublistView(file.readAsBytesSync())));
    }
    await loader.load();
  }

  await load('Roboto', ['roboto-regular.ttf', 'roboto-medium.ttf', 'roboto-bold.ttf']);
  await load('MaterialIcons', ['materialicons-regular.otf']);
}

void main() {
  setUpAll(_loadFonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final width in [360.0, 393.0]) {
    testWidgets('no overflow with 34 unread at ${width.toInt()}px', (tester) async {
      tester.view.physicalSize = Size(width * 3, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      final now = DateTime(2026, 12, 1, 16, 30).toIso8601String();
      final items = [
        for (var i = 0; i < 34; i++)
          {
            'id': i,
            'type': i.isEven ? 'bill_created' : 'payment_received',
            'title': i.isEven ? 'New bill B261201141557 created for TEST Customer 141413' : 'Payment received',
            'message': 'Bill #B261201141557 for ₹80.00 — TEST Customer 141413 (9310332197)',
            'is_read': false,
            'createdAt': now,
          },
      ];

      await tester.pumpWidget(MultiProvider(
        providers: [
          ChangeNotifierProvider<NotificationsProvider>(create: (_) => _FakeNotifications(items)),
          ChangeNotifierProvider(create: (_) => BillsProvider()),
          ChangeNotifierProvider(create: (_) => OrdersProvider()),
        ],
        child: MaterialApp(theme: ThemeData(fontFamily: 'Roboto'), home: const NotificationsScreen()),
      ));
      await tester.pump(const Duration(milliseconds: 300));

      expect(tester.takeException(), isNull);
      expect(find.text('34 new'), findsOneWidget);
      expect(find.byTooltip('Mark all read'), findsOneWidget);
    });
  }
}

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nsyu_catalog_app/features/account/screens/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Checks the login screen opens on Customer login and the
/// "Login as owner" link switches to the shop sign-in and back.
/// Loads the real Roboto and icon fonts so text has true widths.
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

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: ThemeData(fontFamily: 'Roboto'), home: const LoginScreen()));
    await tester.pump(const Duration(milliseconds: 300));
  }

  testWidgets('opens on customer login, link switches to owner', (tester) async {
    await pump(tester);
    expect(find.text('Customer login'), findsOneWidget);
    expect(find.text('Mobile number or email'), findsOneWidget);
    expect(find.text('Sign in with OTP code'), findsOneWidget);
    expect(find.text('Login as owner'), findsOneWidget);

    await tester.ensureVisible(find.text('Login as owner'));
    await tester.tap(find.text('Login as owner'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Shop owner / staff login'), findsOneWidget);
    expect(find.text('Email or username'), findsOneWidget);
    expect(find.text('Sign in with OTP code'), findsNothing);
    expect(find.text('Login as customer'), findsOneWidget);

    // The choice is remembered for next time.
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool('nsyu_login_owner_mode'), isTrue);

    await tester.ensureVisible(find.text('Login as customer'));
    await tester.tap(find.text('Login as customer'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Customer login'), findsOneWidget);
  });

  testWidgets('opens on owner login when owner was picked last time', (tester) async {
    SharedPreferences.setMockInitialValues({'nsyu_login_owner_mode': true});
    await pump(tester);
    expect(find.text('Shop owner / staff login'), findsOneWidget);
  });
}

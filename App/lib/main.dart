import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'config/supabase_config.dart';
import 'providers/auth_provider.dart';
import 'providers/bills_provider.dart';
import 'providers/catalog_provider.dart';
import 'providers/customer_portal_provider.dart';
import 'providers/customer_provider.dart';
import 'providers/notifications_provider.dart';
import 'providers/orders_provider.dart';
import 'providers/payments_provider.dart';
import 'providers/settings_provider.dart';
import 'providers/visibility_provider.dart';
import 'screens/admin/admin_shell_screen.dart';
import 'screens/login_screen.dart';
import 'screens/portal/customer_portal_shell.dart';
import 'screens/root_shell.dart';
import 'screens/staff_shop_picker_screen.dart';
import 'theme/app_theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SupabaseConfig.init();
  runApp(const NsyuApp());
}

class NsyuApp extends StatelessWidget {
  const NsyuApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => CatalogProvider()),
        ChangeNotifierProvider(create: (_) => BillsProvider()),
        ChangeNotifierProvider(create: (_) => OrdersProvider()),
        ChangeNotifierProvider(create: (_) => CustomerProvider()),
        ChangeNotifierProvider(create: (_) => PaymentsProvider()),
        ChangeNotifierProvider(create: (_) => AuthProvider()),
        ChangeNotifierProvider(create: (_) => CustomerPortalProvider()),
        ChangeNotifierProvider(create: (_) => NotificationsProvider()),
        ChangeNotifierProvider(create: (_) => SettingsProvider()),
        ChangeNotifierProvider(create: (_) => VisibilityProvider()),
      ],
      child: MaterialApp(
        title: 'NSYU Mobile Accessories',
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        darkTheme: buildAppDarkTheme(),
        // The screens are designed in light colours only. Following the
        // phone's dark mode made search fields, filters, dropdowns and
        // buttons dark/invisible on light pages, so always use light.
        themeMode: ThemeMode.light,
        home: const AuthGate(),
      ),
    );
  }
}

/// Shows the Login screen until the owner is logged in, then the app.
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final auth = context.read<AuthProvider>();
      if (!auth.loaded) auth.load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    if (!auth.loaded) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    if (auth.isLoggedIn) {
      if (auth.isCustomer) {
        return CustomerPortalShell(
          key: ValueKey('customer-${auth.userEmail}-${auth.registeredMobile}'),
        );
      }

      if (auth.isSuperAdmin) {
        return AdminShellScreen(key: ValueKey('admin-${auth.userEmail}'));
      }

      // Staff assigned to several shops sign in without a shop: they must
      // pick one before any shop-scoped screen loads.
      if (auth.needsShopPick) {
        return const StaffShopPickerScreen();
      }

      final visibility = context.read<VisibilityProvider>();
      if (!visibility.loaded || visibility.currentShopId != auth.shopId) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) {
            visibility.load(shopId: auth.shopId);
          }
        });
      }
      // Keyed by shop so every screen re-initialises (and reloads its data)
      // after switching shops.
      return RootShell(key: ValueKey('shop-${auth.shopId}'));
    }

    final visibility = context.read<VisibilityProvider>();
    if (visibility.loaded) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          context.read<VisibilityProvider>().reset();
          context.read<CustomerPortalProvider>().reset();
        }
      });
    }

    return const LoginScreen();
  }
}

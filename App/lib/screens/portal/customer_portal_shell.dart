import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/customer_portal_provider.dart';
import '../../theme/app_theme.dart';
import 'portal_home_screen.dart';
import 'portal_categories_screen.dart';
import 'portal_orders_screen.dart';
import 'portal_wishlist_screen.dart';
import 'portal_more_screen.dart';

class CustomerPortalShell extends StatefulWidget {
  const CustomerPortalShell({super.key});

  @override
  State<CustomerPortalShell> createState() => _CustomerPortalShellState();
}

class _CustomerPortalShellState extends State<CustomerPortalShell> {
  final List<Widget> _pages = const [
    PortalHomeScreen(),
    PortalCategoriesScreen(),
    PortalOrdersScreen(),
    PortalWishlistScreen(),
    PortalMoreScreen(),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<CustomerPortalProvider>().init();
    });
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final unread = portal.unreadNotifications;
    final currentIndex = portal.selectedTabIndex.clamp(0, _pages.length - 1);

    return Scaffold(
      // This Scaffold already shrinks for the keyboard; stop the pages' own
      // Scaffolds from shrinking a second time.
      body: MediaQuery.removeViewInsets(
        context: context,
        removeBottom: true,
        child: IndexedStack(
          index: currentIndex,
          children: _pages,
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: currentIndex,
        onDestinationSelected: (index) {
          portal.switchTab(index);
        },
        backgroundColor: Colors.white,
        indicatorColor: AppColors.blue50,
        elevation: 8,
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home, color: AppColors.navy900),
            label: 'Home',
          ),
          const NavigationDestination(
            icon: Icon(Icons.category_outlined),
            selectedIcon: Icon(Icons.category_rounded, color: AppColors.navy900),
            label: 'Categories',
          ),
          const NavigationDestination(
            icon: Icon(Icons.receipt_long_outlined),
            selectedIcon: Icon(Icons.receipt_long, color: AppColors.navy900),
            label: 'My Orders',
          ),
          const NavigationDestination(
            icon: Icon(Icons.favorite_outline_rounded),
            selectedIcon: Icon(Icons.favorite_rounded, color: AppColors.navy900),
            label: 'Wishlist',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: unread > 0,
              label: Text(unread > 99 ? '99+' : '$unread'),
              backgroundColor: AppColors.warning,
              child: const Icon(Icons.person_outline),
            ),
            selectedIcon: Badge(
              isLabelVisible: unread > 0,
              label: Text(unread > 99 ? '99+' : '$unread'),
              backgroundColor: AppColors.warning,
              child: const Icon(Icons.person, color: AppColors.navy900),
            ),
            label: 'Account',
          ),
        ],
      ),
    );
  }
}

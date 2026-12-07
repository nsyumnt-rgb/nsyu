import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../features/dashboard/screens/home_screen.dart';
import '../navigation/app_navigation.dart';
import '../navigation/app_tabs.dart';
import '../providers/auth_provider.dart';
import '../providers/visibility_provider.dart';
import '../theme/app_theme.dart';
import '../widgets/app_bottom_nav.dart';
import 'bills_list_screen.dart';
import 'catalog_screen.dart';
import 'ledger_screen.dart';
import 'orders_screen.dart';

/// Root shell with the website's main sections as bottom tabs:
/// bar: Ledger · Billing · Products · Orders · More (drawer); Dashboard opens from More.
/// The shell draws the one persistent bottom bar; tabs keep their state.
class RootShell extends StatefulWidget {
  const RootShell({super.key});

  @override
  State<RootShell> createState() => _RootShellState();
}

class _RootShellState extends State<RootShell> {
  int _index = AppTab.ledger;

  /// Announcement text the user hid this session.
  static String? _hiddenAnnouncement;

  @override
  void initState() {
    super.initState();
    AppNavigation.currentTabNotifier.value = _index;
    AppNavigation.currentTabNotifier.addListener(_onExternalTabChange);
  }

  @override
  void dispose() {
    AppNavigation.currentTabNotifier.removeListener(_onExternalTabChange);
    super.dispose();
  }

  void _onExternalTabChange() {
    final v = AppNavigation.currentTabNotifier.value;
    if (mounted && v >= 0 && v < AppTab.count && v != _index) {
      setState(() => _index = v);
    }
  }

  void _goTo(int i) {
    if (i < 0 || i >= AppTab.count || i == _index) return;
    AppNavigation.currentTabNotifier.value = i;
    setState(() => _index = i);
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final display = context.watch<VisibilityProvider>();
    final tabs = visibleTabs(auth, display.loaded ? display.settings : null);

    // If the open tab was hidden (permission or display setting), move to the first one left.
    var index = _index;
    // Dashboard is not in the bar but stays open when chosen from More.
    if (index != AppTab.dashboard && !tabs.any((t) => t.index == index)) {
      index = tabs.first.index;
      WidgetsBinding.instance.addPostFrameCallback((_) => _goTo(index));
    }
    final home = tabs.first.index;
    final notice = auth.platformAnnouncement;
    final showNotice = notice.isNotEmpty && notice != _hiddenAnnouncement;

    return PopScope(
      canPop: index == home,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop && index != home) _goTo(home);
      },
      child: Scaffold(
        backgroundColor: AppColors.bg,
        body: Column(
          children: [
            if (showNotice)
              _Announcement(text: notice, onHide: () => setState(() => _hiddenAnnouncement = notice)),
            Expanded(
              // The banner already covers the status bar; don't pad the tab again.
              child: MediaQuery.removePadding(
                context: context,
                removeTop: showNotice,
                // This Scaffold already shrinks for the keyboard; stop the
                // tabs' own Scaffolds from shrinking a second time.
                child: MediaQuery.removeViewInsets(
                context: context,
                removeBottom: true,
                child: ShellScope(
                goTo: _goTo,
                currentIndex: index,
                child: IndexedStack(
                  index: index,
                  children: [
                    HomeScreen(onNavigate: _goTo),
                    BillsListScreen(onNavigate: _goTo),
                    CatalogScreen(onNavigate: _goTo),
                    OrdersScreen(onNavigate: _goTo),
                    LedgerScreen(onNavigate: _goTo),
                  ],
                ),
              ),
              ),
              ),
            ),
          ],
        ),
        bottomNavigationBar: AppBottomNav(currentIndex: index, onTap: _goTo, isShellBar: true),
      ),
    );
  }
}

/// Platform-wide notice from the super admin (same banner as the website).
class _Announcement extends StatelessWidget {
  final String text;
  final VoidCallback onHide;
  const _Announcement({required this.text, required this.onHide});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFFFFFBEB),
      child: SafeArea(
        bottom: false,
        child: Container(
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFFDE68A)))),
          padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
          child: Row(
            children: [
              const Icon(Icons.campaign_outlined, size: 18, color: Color(0xFFB45309)),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  text,
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF92400E)),
                ),
              ),
              IconButton(
                tooltip: 'Hide',
                visualDensity: VisualDensity.compact,
                onPressed: onHide,
                icon: const Icon(Icons.close_rounded, size: 18, color: Color(0xFFB45309)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

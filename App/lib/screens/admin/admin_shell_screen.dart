import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/supabase_config.dart';
import '../../providers/auth_provider.dart';
import '../../services/admin_service.dart';
import '../../services/supabase_service.dart';
import '../../theme/app_theme.dart';

/// Super Admin Mobile Console:
/// 0: Dashboard · 1: Shops · 2: Categories · 3: Owners & More
class AdminShellScreen extends StatefulWidget {
  const AdminShellScreen({super.key});

  @override
  State<AdminShellScreen> createState() => _AdminShellScreenState();
}

class _AdminShellScreenState extends State<AdminShellScreen> {
  final AdminService _admin = AdminService();
  int _tabIndex = 0;

  bool _loading = true;
  String? _error;
  Map<String, dynamic> _dashboard = {};
  List<Map<String, dynamic>> _shops = [];
  List<Map<String, dynamic>> _categories = [];
  List<Map<String, dynamic>> _owners = [];

  String _shopFilter = 'all';
  String _shopQuery = '';
  String _catQuery = '';
  final Set<int> _expandedCategoryIds = {};

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        _admin.getDashboard(),
        _admin.getShops(),
        _admin.getCategories(),
        _admin.getOwners(),
      ]);
      if (!mounted) return;
      setState(() {
        _dashboard = results[0] as Map<String, dynamic>;
        _shops = results[1] as List<Map<String, dynamic>>;
        _categories = results[2] as List<Map<String, dynamic>>;
        _owners = results[3] as List<Map<String, dynamic>>;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _signOut() async {
    final auth = context.read<AuthProvider>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign out of Super Admin?'),
        content: const Text('You will return to the sign-in screen.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await auth.logout();
    }
  }

  Future<void> _handleShopAction(Map<String, dynamic> shop, String action) async {
    final shopId = parseInt(shop['id']);
    final shopName = shop['name']?.toString() ?? 'Shop #$shopId';
    String? reason;

    if (action == 'reject' || action == 'suspend') {
      final ctrl = TextEditingController();
      reason = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(action == 'reject' ? 'Reject $shopName' : 'Suspend $shopName'),
          content: TextField(
            controller: ctrl,
            decoration: InputDecoration(
              labelText: action == 'reject' ? 'Rejection Reason (required)' : 'Suspension Reason (optional)',
              hintText: 'Enter reason...',
            ),
            maxLines: 2,
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
              onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
              child: Text(action == 'reject' ? 'Reject' : 'Suspend'),
            ),
          ],
        ),
      );
      if (reason == null) return;
      if (action == 'reject' && reason.isEmpty) {
        if (mounted) showAppSnackBar(context, 'A reason is required to reject a shop.', isError: true);
        return;
      }
    }

    try {
      if (action == 'approve') {
        await _admin.approveShop(shopId);
      } else if (action == 'reject') {
        await _admin.rejectShop(shopId, reason: reason!);
      } else if (action == 'suspend') {
        await _admin.setShopStatus(shopId, 'suspended', reason: reason);
      } else if (action == 'activate') {
        await _admin.setShopStatus(shopId, 'active');
      }
      if (!mounted) return;
      showAppSnackBar(context, 'Updated $shopName successfully.');
      await _loadAll();
    } catch (e) {
      if (mounted) {
        showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
      }
    }
  }

  Future<void> _showCategoryDialog({Map<String, dynamic>? existing}) async {
    final nameCtrl = TextEditingController(text: existing?['name']?.toString() ?? '');
    final aliasCtrl = TextEditingController(text: existing?['alias']?.toString() ?? '');
    String status = existing?['status']?.toString() ?? 'active';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: Text(existing == null ? 'New Category' : 'Edit Category'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Category Name *'),
                textCapitalization: TextCapitalization.words,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: aliasCtrl,
                decoration: const InputDecoration(labelText: 'Alias Code (optional, e.g. CHG)'),
                textCapitalization: TextCapitalization.characters,
              ),
              const SizedBox(height: 12),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Active', style: TextStyle(fontSize: 14)),
                value: status == 'active',
                activeThumbColor: AppColors.emerald,
                onChanged: (v) => setModalState(() => status = v ? 'active' : 'inactive'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(existing == null ? 'Create' : 'Save'),
            ),
          ],
        ),
      ),
    );
    if (saved != true) return;
    if (nameCtrl.text.trim().isEmpty) {
      if (mounted) showAppSnackBar(context, 'Category name is required.', isError: true);
      return;
    }

    try {
      if (existing == null) {
        await _admin.createCategory(name: nameCtrl.text, alias: aliasCtrl.text, status: status);
      } else {
        await _admin.updateCategory(parseInt(existing['id']), name: nameCtrl.text, alias: aliasCtrl.text, status: status);
      }
      if (!mounted) return;
      showAppSnackBar(context, existing == null ? 'Category created.' : 'Category updated.');
      await _loadAll();
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  Future<void> _showSubcategoryDialog(Map<String, dynamic> parentCategory, {Map<String, dynamic>? existing}) async {
    final nameCtrl = TextEditingController(text: existing?['name']?.toString() ?? '');
    String status = existing?['status']?.toString() ?? 'active';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: Text(existing == null
              ? 'Add Subcategory to ${parentCategory['name']}'
              : 'Edit Subcategory'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Subcategory Name *'),
                textCapitalization: TextCapitalization.words,
              ),
              const SizedBox(height: 12),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Active', style: TextStyle(fontSize: 14)),
                value: status == 'active',
                activeThumbColor: AppColors.emerald,
                onChanged: (v) => setModalState(() => status = v ? 'active' : 'inactive'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(existing == null ? 'Add' : 'Save'),
            ),
          ],
        ),
      ),
    );
    if (saved != true) return;
    if (nameCtrl.text.trim().isEmpty) {
      if (mounted) showAppSnackBar(context, 'Subcategory name is required.', isError: true);
      return;
    }

    try {
      if (existing == null) {
        await _admin.createSubcategory(parseInt(parentCategory['id']), name: nameCtrl.text, status: status);
        _expandedCategoryIds.add(parseInt(parentCategory['id']));
      } else {
        await _admin.updateSubcategory(parseInt(existing['id']), name: nameCtrl.text, status: status);
      }
      if (!mounted) return;
      showAppSnackBar(context, existing == null ? 'Subcategory added.' : 'Subcategory updated.');
      await _loadAll();
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  Future<void> _deleteCategory(Map<String, dynamic> cat) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Category?'),
        content: Text('Delete "${cat['name']}" and all its subcategories?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _admin.deleteCategory(parseInt(cat['id']));
      if (!mounted) return;
      showAppSnackBar(context, 'Category deleted.');
      await _loadAll();
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  Future<void> _deleteSubcategory(Map<String, dynamic> sub) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Subcategory?'),
        content: Text('Delete "${sub['name']}"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _admin.deleteSubcategory(parseInt(sub['id']));
      if (!mounted) return;
      showAppSnackBar(context, 'Subcategory deleted.');
      await _loadAll();
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  Future<void> _showBroadcastDialog() async {
    final titleCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    String audience = 'all_owners';

    final send = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Broadcast Notification'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: audience,
                  decoration: const InputDecoration(labelText: 'Audience'),
                  items: const [
                    DropdownMenuItem(value: 'all_owners', child: Text('All Shop Owners')),
                    DropdownMenuItem(value: 'all_employees', child: Text('All Staff')),
                    DropdownMenuItem(value: 'all_customers', child: Text('All Customers')),
                  ],
                  onChanged: (v) => setModalState(() => audience = v ?? 'all_owners'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'Title *'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: msgCtrl,
                  decoration: const InputDecoration(labelText: 'Message *'),
                  maxLines: 3,
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Send Broadcast')),
          ],
        ),
      ),
    );
    if (send != true) return;
    if (titleCtrl.text.trim().isEmpty || msgCtrl.text.trim().isEmpty) {
      if (mounted) showAppSnackBar(context, 'Title and message are required.', isError: true);
      return;
    }

    try {
      final count = await _admin.broadcastNotification(
        targetAudience: audience,
        title: titleCtrl.text,
        message: msgCtrl.text,
      );
      if (mounted) showAppSnackBar(context, 'Broadcast sent to $count recipient(s).');
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  Future<void> _showServerDialog() async {
    final ctrl = TextEditingController(text: SupabaseConfig.apiUrl);
    final save = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Backend API URL'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'API Base URL',
            hintText: 'https://nsyu-backend-api.onrender.com/api',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save & Reload')),
        ],
      ),
    );
    if (save == true && ctrl.text.trim().isNotEmpty) {
      await SupabaseConfig.updateConfig(apiUrl: ctrl.text.trim());
      final health = await SupabaseService().checkHealth();
      if (mounted) {
        showAppSnackBar(
          context,
          health['success'] == true ? 'Server connected.' : 'Saved API URL (check server health).',
          isError: health['success'] != true,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(
          decoration: const BoxDecoration(gradient: AppGradients.primary),
        ),
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'NSYU Super Admin',
              style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700),
            ),
            Text(
              auth.userEmail.isNotEmpty ? auth.userEmail : 'Platform Console',
              style: const TextStyle(color: AppColors.brand100, fontSize: 11.5),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.campaign_outlined, color: Colors.white),
            tooltip: 'Broadcast Notification',
            onPressed: _showBroadcastDialog,
          ),
          IconButton(
            icon: const Icon(Icons.refresh_rounded, color: Colors.white),
            tooltip: 'Refresh',
            onPressed: _loadAll,
          ),
          IconButton(
            icon: const Icon(Icons.logout_rounded, color: Colors.white),
            tooltip: 'Sign out',
            onPressed: _signOut,
          ),
        ],
      ),
      body: _loading
          ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 5))
          : _error != null
              ? Center(
                  child: EmptyState(
                    icon: Icons.admin_panel_settings_outlined,
                    title: 'Failed to Load Admin Console',
                    subtitle: _error!,
                    buttonLabel: 'Retry',
                    onButtonPressed: _loadAll,
                  ),
                )
              : IndexedStack(
                  index: _tabIndex,
                  children: [
                    _buildDashboardTab(),
                    _buildShopsTab(),
                    _buildCategoriesTab(),
                    _buildOwnersMoreTab(),
                  ],
                ),
      floatingActionButton: _tabIndex == 2
          ? FloatingActionButton.extended(
              backgroundColor: AppColors.emerald,
              foregroundColor: Colors.white,
              onPressed: () => _showCategoryDialog(),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add Category'),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (i) => setState(() => _tabIndex = i),
        backgroundColor: Colors.white,
        indicatorColor: AppColors.brand100,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard_rounded, color: AppColors.brand700),
            label: 'Overview',
          ),
          NavigationDestination(
            icon: Icon(Icons.store_mall_directory_outlined),
            selectedIcon: Icon(Icons.store_mall_directory_rounded, color: AppColors.brand700),
            label: 'Shops',
          ),
          NavigationDestination(
            icon: Icon(Icons.category_outlined),
            selectedIcon: Icon(Icons.category_rounded, color: AppColors.brand700),
            label: 'Categories',
          ),
          NavigationDestination(
            icon: Icon(Icons.people_outline_rounded),
            selectedIcon: Icon(Icons.people_rounded, color: AppColors.brand700),
            label: 'Owners',
          ),
        ],
      ),
    );
  }

  Widget _buildDashboardTab() {
    final pendingShops = _shops.where((s) => s['status'] == 'pending_approval').toList();
    final recentLogs = (_dashboard['recent_activity'] as List?) ?? [];

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: _statCard(
                  'Active Shops',
                  '${parseInt(_dashboard['active_shops'])} / ${parseInt(_dashboard['total_shops'])}',
                  Icons.store_rounded,
                  AppColors.emerald,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _statCard(
                  'Pending Approval',
                  '${parseInt(_dashboard['pending_shops'])}',
                  Icons.hourglass_top_rounded,
                  parseInt(_dashboard['pending_shops']) > 0 ? AppColors.warning : AppColors.textSecondary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _statCard(
                  'Platform Users',
                  '${parseInt(_dashboard['total_users'])}',
                  Icons.groups_outlined,
                  AppColors.navy900,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.currency_rupee_rounded, size: 18, color: AppColors.emerald),
                          SizedBox(width: 6),
                          Expanded(
                            child: Text('Total Sales', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      AmountText(
                        amount: parseDouble(_dashboard['total_sales_amount']),
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.emerald,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          if (pendingShops.isNotEmpty) ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Pending Shop Approvals', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                TextButton(onPressed: () => setState(() => _tabIndex = 1), child: const Text('See All')),
              ],
            ),
            const SizedBox(height: 8),
            ...pendingShops.map((shop) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _buildShopCard(shop),
                )),
            const SizedBox(height: 12),
          ],
          const Text('Recent Platform Audit Log', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          if (recentLogs.isEmpty)
            const AppCard(
              child: Text('No recent admin audit events yet.', style: TextStyle(color: AppColors.textSecondary)),
            )
          else
            ...recentLogs.take(8).map((log) {
              final map = Map<String, dynamic>.from(log as Map);
              return AppCard(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                child: Row(
                  children: [
                    const Icon(Icons.verified_user_outlined, size: 18, color: AppColors.brand600),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${map['action'] ?? ''} · ${map['target_name'] ?? map['target_type'] ?? ''}',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          Text(
                            '${map['super_admin_email'] ?? ''} • ${formatDateSafe(map['created_at']?.toString(), 'dd MMM, hh:mm a')}',
                            style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _statCard(String label, String value, IconData icon, Color color) {
    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: color),
              const SizedBox(width: 6),
              Expanded(
                child: Text(label, style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            value,
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }

  Widget _buildShopsTab() {
    final filtered = _shops.where((s) {
      if (_shopFilter != 'all' && s['status'] != _shopFilter) return false;
      if (_shopQuery.isNotEmpty) {
        final q = _shopQuery.toLowerCase();
        final hay = '${s['name'] ?? ''} ${s['code'] ?? ''} ${s['owner']?['name'] ?? ''} ${s['owner']?['email'] ?? ''}'.toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }).toList();

    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
          child: Column(
            children: [
              TextField(
                onChanged: (v) => setState(() => _shopQuery = v.trim()),
                decoration: const InputDecoration(
                  hintText: 'Search shop, code or owner...',
                  prefixIcon: Icon(Icons.search_rounded),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _filterChip('All (${_shops.length})', 'all', _shopFilter == 'all', () => setState(() => _shopFilter = 'all')),
                    const SizedBox(width: 8),
                    _filterChip('Pending', 'pending_approval', _shopFilter == 'pending_approval', () => setState(() => _shopFilter = 'pending_approval')),
                    const SizedBox(width: 8),
                    _filterChip('Active', 'active', _shopFilter == 'active', () => setState(() => _shopFilter = 'active')),
                    const SizedBox(width: 8),
                    _filterChip('Suspended', 'suspended', _shopFilter == 'suspended', () => setState(() => _shopFilter = 'suspended')),
                  ],
                ),
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadAll,
            child: filtered.isEmpty
                ? const Center(
                    child: EmptyState(
                      icon: Icons.store_outlined,
                      title: 'No Shops Found',
                      subtitle: 'Try changing the status filter or search query.',
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(14),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, i) => _buildShopCard(filtered[i]),
                  ),
          ),
        ),
      ],
    );
  }

  Widget _buildShopCard(Map<String, dynamic> shop) {
    final status = shop['status']?.toString() ?? 'active';
    final owner = shop['owner'] as Map?;
    Color badgeColor = AppColors.emerald;
    Color badgeBg = AppColors.brand50;
    if (status == 'pending_approval') {
      badgeColor = AppColors.warning;
      badgeBg = AppColors.warningBg;
    } else if (status == 'suspended') {
      badgeColor = AppColors.danger;
      badgeBg = AppColors.dangerBg;
    }

    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      shop['name']?.toString() ?? 'Shop',
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Code: ${shop['code'] ?? '—'} · Owner: ${owner?['name'] ?? '—'}',
                      style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(20)),
                child: Text(
                  status.replaceAll('_', ' ').toUpperCase(),
                  style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: badgeColor),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              if (status == 'pending_approval') ...[
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () => _handleShopAction(shop, 'approve'),
                    icon: const Icon(Icons.check_rounded, size: 16),
                    label: const Text('Approve'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger),
                    onPressed: () => _handleShopAction(shop, 'reject'),
                    icon: const Icon(Icons.close_rounded, size: 16),
                    label: const Text('Reject'),
                  ),
                ),
              ] else if (status == 'active') ...[
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger),
                  onPressed: () => _handleShopAction(shop, 'suspend'),
                  icon: const Icon(Icons.pause_circle_outline_rounded, size: 16),
                  label: const Text('Suspend Shop'),
                ),
              ] else ...[
                FilledButton.icon(
                  onPressed: () => _handleShopAction(shop, 'activate'),
                  icon: const Icon(Icons.play_arrow_rounded, size: 16),
                  label: const Text('Activate Shop'),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCategoriesTab() {
    final filtered = _categories.where((c) {
      if (_catQuery.isEmpty) return true;
      final q = _catQuery.toLowerCase();
      if ((c['name']?.toString().toLowerCase() ?? '').contains(q)) return true;
      final subs = (c['subcategories'] as List?) ?? [];
      return subs.any((s) => (s['name']?.toString().toLowerCase() ?? '').contains(q));
    }).toList();

    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.all(14),
          child: TextField(
            onChanged: (v) => setState(() => _catQuery = v.trim()),
            decoration: const InputDecoration(
              hintText: 'Search categories & subcategories...',
              prefixIcon: Icon(Icons.search_rounded),
              isDense: true,
            ),
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadAll,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
              itemCount: filtered.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (_, i) {
                final cat = filtered[i];
                final id = parseInt(cat['id']);
                final subs = (cat['subcategories'] as List?)?.cast<Map<String, dynamic>>() ?? [];
                final expanded = _expandedCategoryIds.contains(id);

                return AppCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    children: [
                      InkWell(
                        onTap: () => setState(() {
                          if (expanded) {
                            _expandedCategoryIds.remove(id);
                          } else {
                            _expandedCategoryIds.add(id);
                          }
                        }),
                        child: Row(
                          children: [
                            Icon(
                              expanded ? Icons.keyboard_arrow_down_rounded : Icons.keyboard_arrow_right_rounded,
                              color: AppColors.navy900,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${cat['name'] ?? ''} (${cat['alias'] ?? ''})',
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                                  ),
                                  Text(
                                    '${subs.length} subcategories · ${parseInt(cat['product_count'])} products · ${cat['status'] ?? 'active'}',
                                    style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.add_circle_outline_rounded, size: 20, color: AppColors.emerald),
                              tooltip: 'Add Subcategory',
                              onPressed: () => _showSubcategoryDialog(cat),
                            ),
                            IconButton(
                              icon: const Icon(Icons.edit_outlined, size: 19, color: AppColors.navy900),
                              onPressed: () => _showCategoryDialog(existing: cat),
                            ),
                            IconButton(
                              icon: const Icon(Icons.delete_outline_rounded, size: 19, color: AppColors.danger),
                              onPressed: () => _deleteCategory(cat),
                            ),
                          ],
                        ),
                      ),
                      if (expanded) ...[
                        const Divider(height: 12),
                        if (subs.isEmpty)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: TextButton.icon(
                              onPressed: () => _showSubcategoryDialog(cat),
                              icon: const Icon(Icons.add_rounded, size: 16),
                              label: const Text('Add First Subcategory'),
                            ),
                          )
                        else
                          ...subs.map((sub) => Container(
                                margin: const EdgeInsets.only(bottom: 6),
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: AppColors.bg,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.subdirectory_arrow_right_rounded, size: 16, color: AppColors.textSecondary),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        '${sub['name'] ?? ''} · ${parseInt(sub['product_count'])} items',
                                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
                                      ),
                                    ),
                                    IconButton(
                                      icon: const Icon(Icons.edit_outlined, size: 17),
                                      onPressed: () => _showSubcategoryDialog(cat, existing: sub),
                                    ),
                                    IconButton(
                                      icon: const Icon(Icons.delete_outline_rounded, size: 17, color: AppColors.danger),
                                      onPressed: () => _deleteSubcategory(sub),
                                    ),
                                  ],
                                ),
                              )),
                      ],
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOwnersMoreTab() {
    final visibleOwners = _owners.where((o) => o['is_super_admin'] != true).toList();
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          AppCard(
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.dns_outlined, color: AppColors.emerald),
              title: const Text('API Server Connection', style: TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(SupabaseConfig.apiUrl, style: const TextStyle(fontSize: 12)),
              trailing: TextButton(onPressed: _showServerDialog, child: const Text('Change')),
            ),
          ),
          const SizedBox(height: 14),
          Text('Registered Business Owners (${visibleOwners.length})', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          ...visibleOwners.map((owner) {
            final status = owner['status']?.toString() ?? 'active';
            final shops = (owner['shops'] as List?) ?? [];
            final isActive = status == 'active';

            return AppCard(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(owner['name']?.toString() ?? 'Owner', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                        Text(
                          '${owner['email'] ?? ''} · ${shops.length} shop(s)',
                          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  FilledButton.tonal(
                    onPressed: () async {
                      final next = isActive ? 'suspended' : 'active';
                      try {
                        await _admin.setOwnerStatus(parseInt(owner['id']), next);
                        if (mounted) {
                          showAppSnackBar(context, 'Owner status updated to $next.');
                          await _loadAll();
                        }
                      } catch (e) {
                        if (mounted) showAppSnackBar(context, e.toString().replaceAll('Exception: ', ''), isError: true);
                      }
                    },
                    child: Text(isActive ? 'Suspend' : 'Activate'),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _filterChip(String label, String key, bool selected, VoidCallback onTap) {
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
      selectedColor: AppColors.emerald,
      labelStyle: TextStyle(
        color: selected ? Colors.white : AppColors.textPrimary,
        fontWeight: FontWeight.w600,
        fontSize: 12,
      ),
    );
  }
}

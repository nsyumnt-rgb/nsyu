import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/customer_portal_provider.dart';
import '../../theme/app_theme.dart';
import '../../widgets/page_chrome.dart';

/// Customer multi-shop selector screen. Switching shops issues a shop-scoped
/// customer token via `/api/customer-portal/shops/switch` without mixing tenant data.
class PortalShopPickerScreen extends StatefulWidget {
  const PortalShopPickerScreen({super.key});

  @override
  State<PortalShopPickerScreen> createState() => _PortalShopPickerScreenState();
}

class _PortalShopPickerScreenState extends State<PortalShopPickerScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  bool _loading = true;
  bool _switching = false;
  String _query = '';
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await context.read<CustomerPortalProvider>().refreshShops();
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickShop(Map<String, dynamic> shop) async {
    if (shop['isCurrent'] == true) {
      Navigator.pop(context, false);
      return;
    }
    final shopId = parseInt(shop['id']);
    final shopName = shop['name']?.toString() ?? 'Shop';
    setState(() => _switching = true);
    try {
      await context.read<CustomerPortalProvider>().switchShop(shopId);
      if (!mounted) return;
      showAppSnackBar(context, 'Switched shop to $shopName');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _switching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final shops = context.watch<CustomerPortalProvider>().shops;
    final filtered = shops.where((s) {
      if (_query.isEmpty) return true;
      final q = _query.toLowerCase();
      return '${s['name'] ?? ''} ${s['code'] ?? ''} ${s['address'] ?? ''}'.toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: _switching ? null : () => Navigator.pop(context),
        ),
        title: const Text('Select Shop', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
      ),
      body: Column(
        children: [
          Container(
            color: Colors.white,
            padding: const EdgeInsets.all(14),
            child: AppSearchField(
              controller: _searchCtrl,
              hint: 'Search shop name, code or city...',
              onChanged: (v) => setState(() => _query = v.trim()),
            ),
          ),
          const Divider(height: 1, color: AppColors.border),
          Expanded(
            child: _loading && shops.isEmpty
                ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 4))
                : _error != null
                    ? Center(
                        child: EmptyState(
                          icon: Icons.storefront_outlined,
                          title: 'Could Not Load Shops',
                          subtitle: _error!,
                          buttonLabel: 'Retry',
                          onButtonPressed: _load,
                        ),
                      )
                    : filtered.isEmpty
                        ? const Center(
                            child: EmptyState(
                              icon: Icons.storefront_outlined,
                              title: 'No Matching Shops',
                              subtitle: 'Try clearing your search filter.',
                            ),
                          )
                        : RefreshIndicator(
                            onRefresh: _load,
                            child: ListView.separated(
                              padding: const EdgeInsets.all(14),
                              itemCount: filtered.length,
                              separatorBuilder: (_, __) => const SizedBox(height: 10),
                              itemBuilder: (_, idx) {
                                final shop = filtered[idx];
                                final isCurrent = shop['isCurrent'] == true;
                                final acceptsOrders = shop['acceptsOrders'] != false;
                                final deliveryFee = parseDouble(shop['deliveryCharge']);
                                final address = shop['address']?.toString() ?? '';

                                return AppCard(
                                  onTap: _switching ? null : () => _pickShop(shop),
                                  border: isCurrent
                                      ? Border.all(color: AppColors.brand600, width: 1.5)
                                      : Border.all(color: AppColors.border),
                                  padding: const EdgeInsets.all(14),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 46,
                                        height: 46,
                                        decoration: BoxDecoration(
                                          color: isCurrent ? AppColors.brand50 : AppColors.slate100,
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: Icon(
                                          Icons.storefront_rounded,
                                          color: isCurrent ? AppColors.brand700 : AppColors.navy900,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: Text(
                                                    shop['name']?.toString() ?? 'Shop',
                                                    style: const TextStyle(
                                                      fontSize: 15,
                                                      fontWeight: FontWeight.w700,
                                                      color: AppColors.forest,
                                                    ),
                                                  ),
                                                ),
                                                if (isCurrent)
                                                  const StatusChip(label: 'ACTIVE', variant: StatusChipVariant.success),
                                              ],
                                            ),
                                            const SizedBox(height: 3),
                                            Text(
                                              'Code: ${shop['code'] ?? '—'}${address.isNotEmpty ? ' · $address' : ''}',
                                              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                            const SizedBox(height: 6),
                                            Wrap(
                                              spacing: 6,
                                              runSpacing: 4,
                                              children: [
                                                StatusChip(
                                                  label: acceptsOrders ? 'Taking Orders' : 'Orders Paused',
                                                  variant: acceptsOrders ? StatusChipVariant.info : StatusChipVariant.warning,
                                                ),
                                                if (deliveryFee > 0)
                                                  StatusChip(
                                                    label: 'Delivery ₹${deliveryFee.toStringAsFixed(0)}',
                                                    variant: StatusChipVariant.neutral,
                                                  )
                                                else
                                                  const StatusChip(label: 'Free Delivery', variant: StatusChipVariant.success),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      if (_switching)
                                        const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                                      else
                                        const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                                    ],
                                  ),
                                );
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

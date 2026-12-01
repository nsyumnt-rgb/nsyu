import 'dart:convert';

import 'package:flutter/material.dart';

import '../config/supabase_config.dart';
import '../services/supabase_service.dart';

import '../theme/app_theme.dart';
import 'app_bottom_nav.dart';
import 'app_menu_drawer.dart';

/// The "More" menu is now the website-style side drawer ([AppMenuDrawer]).
/// This wrapper keeps older call sites working.
class MoreMenuSheet {
  static void show(
    BuildContext context, {
    ValueChanged<int>? onNavigate,
    BottomNavMode navMode = BottomNavMode.catalog,
  }) {
    AppMenuDrawer.show(context);
  }
}

/// Plan & Subscription sheet: shows the plan the platform admin assigned to
/// this shop (GET /shops/subscription), or says that none is assigned.
void showMyPlanSheet(BuildContext context) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).padding.bottom + 20),
      child: FutureBuilder<Map<String, dynamic>?>(
        future: _loadPlan(),
        builder: (ctx, snap) {
          final loading = snap.connectionState != ConnectionState.done;
          final plan = snap.data;
          final failed = snap.hasError;
          final features = (plan?['features'] as List?)?.map((e) => '$e').toList() ?? const <String>[];
          final price = (plan?['price'] as num?)?.toDouble();
          final period = '${plan?['billingPeriod'] ?? ''}';
          final end = '${plan?['endDate'] ?? ''}';
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(color: const Color(0xFFCBD5E1), borderRadius: BorderRadius.circular(2)),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(12)),
                    child: const Icon(Icons.workspace_premium_outlined, color: Color(0xFFD97706), size: 28),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          loading
                              ? 'Loading your plan...'
                              : failed
                                  ? 'Could not load your plan'
                                  : plan == null
                                      ? 'No plan assigned'
                                      : '${plan['planName']}',
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.navy900),
                        ),
                        const SizedBox(height: 2),
                        if (!loading && plan != null)
                          Text(
                            [
                              'Active',
                              if (price != null) price == 0 ? 'Free' : '₹${price.toStringAsFixed(price % 1 == 0 ? 0 : 2)}${period.isNotEmpty ? ' / $period' : ''}',
                              end.isNotEmpty ? 'until $end' : 'no end date',
                            ].join(' • '),
                            style: const TextStyle(fontSize: 12, color: AppColors.success, fontWeight: FontWeight.w600),
                          ),
                      ],
                    ),
                  ),
                  IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                ],
              ),
              const SizedBox(height: 14),
              if (loading)
                const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
              else if (failed)
                const Text('Check your internet connection and try again.', style: TextStyle(color: AppColors.textSecondary))
              else if (plan == null)
                const Text(
                  'Your shop has no subscription plan set up. You can keep using the app; contact NSYU support from Help & support to ask about plans.',
                  style: TextStyle(color: AppColors.textSecondary, height: 1.4),
                )
              else ...[
                if ('${plan['description'] ?? ''}'.isNotEmpty)
                  Text('${plan['description']}', style: const TextStyle(color: AppColors.textSecondary, height: 1.4)),
                if (features.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Text('Included in your plan', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.navy900)),
                  const SizedBox(height: 6),
                  ...features.map((f) => _planFeature(Icons.check_circle_rounded, f)),
                ],
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: PrimaryButton(label: 'Close', onPressed: () => Navigator.pop(ctx)),
              ),
            ],
          );
        },
      ),
    ),
  );
}

Future<Map<String, dynamic>?> _loadPlan() async {
  final res = await SupabaseService().authedGet(Uri.parse('${SupabaseConfig.apiUrl}/shops/subscription'));
  if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
  final data = jsonDecode(res.body)['data'];
  return data is Map<String, dynamic> ? data : null;
}

Widget _planFeature(IconData icon, String text) {
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(
      children: [
        Icon(icon, color: AppColors.success, size: 18),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 12.5,
              color: AppColors.textPrimary,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    ),
  );
}

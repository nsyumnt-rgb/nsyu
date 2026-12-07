import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/catalog_provider.dart';

/// Thin strip shown while the product list comes from the copy saved on
/// this device because the server could not be reached.
class OfflineProductsBanner extends StatelessWidget {
  const OfflineProductsBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<CatalogProvider>();
    final at = provider.productsLoadedAt;
    final when = at == null ? '' : ' from ${TimeOfDay.fromDateTime(at).format(context)}';
    return Container(
      width: double.infinity,
      color: const Color(0xFFFEF3C7),
      padding: const EdgeInsets.fromLTRB(14, 6, 6, 6),
      child: Row(
        children: [
          const Icon(Icons.cloud_off_rounded, size: 16, color: Color(0xFF92400E)),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Offline — showing saved products$when. Updates when the network is back.',
              style: const TextStyle(fontSize: 11.5, color: Color(0xFF92400E), fontWeight: FontWeight.w600),
            ),
          ),
          TextButton(
            onPressed: provider.refreshProductsQuietly,
            style: TextButton.styleFrom(
              foregroundColor: const Color(0xFF92400E),
              minimumSize: const Size(0, 30),
              padding: const EdgeInsets.symmetric(horizontal: 8),
            ),
            child: const Text('Retry', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }
}

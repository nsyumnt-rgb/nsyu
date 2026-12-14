import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';

class PortalAddressesScreen extends StatefulWidget {
  final bool selectMode;
  const PortalAddressesScreen({super.key, this.selectMode = false});

  @override
  State<PortalAddressesScreen> createState() => _PortalAddressesScreenState();
}

class _PortalAddressesScreenState extends State<PortalAddressesScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    await context.read<CustomerPortalProvider>().refreshAddresses();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _showAddressForm({Map<String, dynamic>? existing}) async {
    final portal = context.read<CustomerPortalProvider>();
    final cust = portal.customer;

    final labelCtrl = TextEditingController(text: existing?['label']?.toString() ?? 'Home');
    final nameCtrl = TextEditingController(text: existing?['contact_name']?.toString() ?? cust?['name']?.toString() ?? '');
    final phoneCtrl = TextEditingController(text: existing?['contact_phone']?.toString() ?? cust?['phone']?.toString() ?? '');
    final houseCtrl = TextEditingController(text: existing?['house_building']?.toString() ?? '');
    final streetCtrl = TextEditingController(text: existing?['street_area']?.toString() ?? '');
    final landmarkCtrl = TextEditingController(text: existing?['landmark']?.toString() ?? '');
    final cityCtrl = TextEditingController(text: existing?['city']?.toString() ?? '');
    final stateCtrl = TextEditingController(text: existing?['state']?.toString() ?? '');
    final pinCtrl = TextEditingController(text: existing?['pincode']?.toString() ?? '');
    bool isDefault = existing?['is_default'] == true;
    bool saving = false;
    String? errText;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      existing == null ? 'Add Delivery Address' : 'Edit Delivery Address',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                    ),
                    IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                  ],
                ),
                if (errText != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Text(errText!, style: const TextStyle(color: AppColors.danger, fontSize: 12.5, fontWeight: FontWeight.w600)),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(controller: labelCtrl, decoration: const InputDecoration(labelText: 'Label (Home/Work)', isDense: true)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(controller: phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Contact Phone *', isDense: true)),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Contact Name *', isDense: true)),
                const SizedBox(height: 10),
                TextField(controller: houseCtrl, decoration: const InputDecoration(labelText: 'House / Building / Shop No. *', isDense: true)),
                const SizedBox(height: 10),
                TextField(controller: streetCtrl, decoration: const InputDecoration(labelText: 'Street / Area / Market *', isDense: true)),
                const SizedBox(height: 10),
                TextField(controller: landmarkCtrl, decoration: const InputDecoration(labelText: 'Landmark (Optional)', isDense: true)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(child: TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City *', isDense: true))),
                    const SizedBox(width: 8),
                    Expanded(child: TextField(controller: stateCtrl, decoration: const InputDecoration(labelText: 'State *', isDense: true))),
                    const SizedBox(width: 8),
                    SizedBox(
                      width: 96,
                      child: TextField(controller: pinCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Pincode *', isDense: true)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Set as default address', style: TextStyle(fontSize: 13)),
                  value: isDefault,
                  activeColor: AppColors.brand600,
                  onChanged: (v) => setModalState(() => isDefault = v ?? false),
                ),
                const SizedBox(height: 10),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: AppColors.brand600, padding: const EdgeInsets.symmetric(vertical: 13)),
                  onPressed: saving
                      ? null
                      : () async {
                          final payload = {
                            'label': labelCtrl.text.trim(),
                            'contact_name': nameCtrl.text.trim(),
                            'contact_phone': phoneCtrl.text.trim(),
                            'house_building': houseCtrl.text.trim(),
                            'street_area': streetCtrl.text.trim(),
                            'landmark': landmarkCtrl.text.trim(),
                            'city': cityCtrl.text.trim(),
                            'state': stateCtrl.text.trim(),
                            'pincode': pinCtrl.text.trim(),
                            'is_default': isDefault,
                          };
                          setModalState(() {
                            saving = true;
                            errText = null;
                          });
                          try {
                            final saved = existing == null
                                ? await _service.createAddress(payload)
                                : await _service.updateAddress(parseInt(existing['id']), payload);
                            await portal.refreshAddresses();
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (widget.selectMode && mounted) {
                              Navigator.pop(context, saved);
                            }
                          } catch (e) {
                            setModalState(() {
                              saving = false;
                              errText = e.toString().replaceFirst('Exception: ', '');
                            });
                          }
                        },
                  child: saving
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Text('Save Address', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final addresses = context.watch<CustomerPortalProvider>().addresses;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        leading: IconButton(icon: const Icon(Icons.arrow_back, color: Colors.white), onPressed: () => Navigator.pop(context)),
        title: const Text('Saved Addresses', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.add_rounded, color: Colors.white), onPressed: () => _showAddressForm()),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        onPressed: () => _showAddressForm(),
        icon: const Icon(Icons.add_location_alt_outlined),
        label: const Text('Add Address'),
      ),
      body: _loading && addresses.isEmpty
          ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 3))
          : addresses.isEmpty
              ? Center(
                  child: EmptyState(
                    icon: Icons.location_off_outlined,
                    title: 'No Saved Addresses',
                    subtitle: 'Add a delivery address for faster checkout.',
                    buttonLabel: 'Add Delivery Address',
                    onButtonPressed: () => _showAddressForm(),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
                    itemCount: addresses.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, idx) {
                      final addr = addresses[idx];
                      final isDef = addr['is_default'] == true;
                      return AppCard(
                        onTap: widget.selectMode ? () => Navigator.pop(context, addr) : () => _showAddressForm(existing: addr),
                        border: isDef ? Border.all(color: AppColors.brand600, width: 1.4) : null,
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Pill((addr['label'] ?? 'Home').toString(), tone: isDef ? Tone.brand : Tone.neutral),
                                if (isDef) ...[
                                  const SizedBox(width: 6),
                                  const Pill('DEFAULT', tone: Tone.success),
                                ],
                                const Spacer(),
                                IconButton(
                                  icon: const Icon(Icons.edit_outlined, size: 18),
                                  onPressed: () => _showAddressForm(existing: addr),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline, size: 18, color: AppColors.danger),
                                  onPressed: () async {
                                    await _service.deleteAddress(parseInt(addr['id']));
                                    await _load();
                                  },
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${addr['contact_name'] ?? ''} · ${addr['contact_phone'] ?? ''}',
                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              [
                                addr['house_building'],
                                addr['street_area'],
                                if ((addr['landmark']?.toString() ?? '').isNotEmpty) 'Near ${addr['landmark']}',
                                '${addr['city'] ?? ''}, ${addr['state'] ?? ''} - ${addr['pincode'] ?? ''}',
                              ].where((e) => e != null && e.toString().isNotEmpty).join(', '),
                              style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.35),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}

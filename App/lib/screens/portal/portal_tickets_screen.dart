import 'package:flutter/material.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';

class PortalTicketsScreen extends StatefulWidget {
  const PortalTicketsScreen({super.key});

  @override
  State<PortalTicketsScreen> createState() => _PortalTicketsScreenState();
}

class _PortalTicketsScreenState extends State<PortalTicketsScreen> {
  final CustomerPortalService _service = CustomerPortalService();
  List<Map<String, dynamic>> _tickets = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _service.listTickets();
      if (mounted) setState(() => _tickets = list);
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _createTicket() async {
    final subjCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    String category = 'order';
    bool submitting = false;

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: const Text('New Support Request', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: category,
                  decoration: const InputDecoration(labelText: 'Topic', isDense: true),
                  items: const [
                    DropdownMenuItem(value: 'order', child: Text('Order / Delivery')),
                    DropdownMenuItem(value: 'payment', child: Text('Payment / Refund')),
                    DropdownMenuItem(value: 'product', child: Text('Product Quality / Return')),
                    DropdownMenuItem(value: 'general', child: Text('General Question')),
                  ],
                  onChanged: (v) => setD(() => category = v ?? 'order'),
                ),
                const SizedBox(height: 10),
                TextField(controller: subjCtrl, decoration: const InputDecoration(labelText: 'Subject *', isDense: true)),
                const SizedBox(height: 10),
                TextField(
                  controller: msgCtrl,
                  decoration: const InputDecoration(labelText: 'Describe your issue *', isDense: true),
                  maxLines: 3,
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: submitting
                  ? null
                  : () async {
                      if (subjCtrl.text.trim().isEmpty || msgCtrl.text.trim().isEmpty) {
                        showAppSnackBar(context, 'Subject and description are required', isError: true);
                        return;
                      }
                      setD(() => submitting = true);
                      try {
                        await _service.createTicket(
                          subject: subjCtrl.text,
                          message: msgCtrl.text,
                          category: category,
                        );
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showAppSnackBar(context, 'Support ticket submitted to shop');
                          _load();
                        }
                      } catch (e) {
                        setD(() => submitting = false);
                        if (mounted) showAppSnackBar(context, '$e', isError: true);
                      }
                    },
              child: Text(submitting ? 'Sending...' : 'Submit'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(decoration: const BoxDecoration(gradient: AppGradients.primary)),
        elevation: 0,
        leading: IconButton(icon: const Icon(Icons.arrow_back, color: Colors.white), onPressed: () => Navigator.pop(context)),
        title: const Text('Help & Support', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.add_rounded, color: Colors.white), onPressed: _createTicket),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: AppColors.brand600,
        foregroundColor: Colors.white,
        onPressed: _createTicket,
        icon: const Icon(Icons.support_agent_rounded),
        label: const Text('Contact Shop'),
      ),
      body: _loading
          ? Padding(padding: const EdgeInsets.all(16), child: SkeletonLoader.list(count: 4))
          : _tickets.isEmpty
              ? Center(
                  child: EmptyState(
                    icon: Icons.headset_mic_outlined,
                    title: 'No Support Tickets',
                    subtitle: 'Need help with an order, payment, or product? Reach out to the shop anytime.',
                    buttonLabel: 'Create Support Request',
                    onButtonPressed: _createTicket,
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
                    itemCount: _tickets.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, idx) {
                      final t = _tickets[idx];
                      final status = (t['status'] ?? 'open').toString();
                      return AppCard(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    t['subject']?.toString() ?? 'Support Request',
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: AppColors.forest),
                                  ),
                                ),
                                StatusChip(
                                  label: status.replaceAll('_', ' ').toUpperCase(),
                                  variant: status == 'resolved' || status == 'closed'
                                      ? StatusChipVariant.success
                                      : StatusChipVariant.warning,
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(t['message']?.toString() ?? '', style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
                            if ((t['admin_reply']?.toString() ?? '').isNotEmpty) ...[
                              const Divider(height: 14),
                              Text('Shop Reply: ${t['admin_reply']}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.brand700)),
                            ],
                          ],
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}

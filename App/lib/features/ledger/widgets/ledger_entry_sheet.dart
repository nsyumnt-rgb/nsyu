import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../../models/customer.dart';
import '../../../models/customer_ledger_entry.dart';
import '../../../services/supabase_service.dart';
import '../../../theme/app_theme.dart';
import '../../../widgets/photo_picker.dart';

/// Khata entry form: "Received" (customer paid you) or "Give" (you gave).
/// Amount, notes, date and an optional photo from the camera or gallery.
/// With [entry] it edits that entry instead and offers Delete (needs the
/// owner password). Returns 'saved', 'deleted' or null.
Future<String?> showLedgerEntrySheet(BuildContext context,
    {required Customer customer, required bool isGive, CustomerLedgerEntry? entry}) {
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => _LedgerEntrySheet(customer: customer, isGive: isGive, entry: entry),
  );
}

class _LedgerEntrySheet extends StatefulWidget {
  final Customer customer;
  final bool isGive;
  final CustomerLedgerEntry? entry;
  const _LedgerEntrySheet({required this.customer, required this.isGive, this.entry});

  @override
  State<_LedgerEntrySheet> createState() => _LedgerEntrySheetState();
}

class _LedgerEntrySheetState extends State<_LedgerEntrySheet> {
  final _amountCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  DateTime _date = DateTime.now();
  XFile? _photo;
  bool _saving = false;
  String? _error;

  Color get _color => widget.isGive ? AppColors.danger : AppColors.success;
  bool get _editing => widget.entry != null;

  @override
  void initState() {
    super.initState();
    final e = widget.entry;
    if (e != null) {
      _amountCtrl.text = e.amount == e.amount.roundToDouble() ? e.amount.toStringAsFixed(0) : e.amount.toStringAsFixed(2);
      final n = e.notes;
      _notesCtrl.text = n == null || n == 'Payment received' ? '' : n;
      _date = e.entryDate;
    }
  }

  /// Asks for the owner password, then deletes the entry.
  Future<void> _delete() async {
    final passCtrl = TextEditingController();
    final password = await showDialog<String>(
      context: context,
      builder: (c) {
        var hidden = true;
        return StatefulBuilder(
          builder: (c, setD) => AlertDialog(
            title: const Text('Delete this entry?'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('The balance will change. Enter your password to confirm.', style: TextStyle(fontSize: 13)),
                const SizedBox(height: 12),
                TextField(
                  controller: passCtrl,
                  autofocus: true,
                  obscureText: hidden,
                  decoration: InputDecoration(
                    labelText: 'Password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      icon: Icon(hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                      onPressed: () => setD(() => hidden = !hidden),
                    ),
                  ),
                  onSubmitted: (v) => Navigator.pop(c, v),
                ),
              ],
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
                onPressed: () => Navigator.pop(c, passCtrl.text),
                child: const Text('Delete'),
              ),
            ],
          ),
        );
      },
    );
    passCtrl.dispose();
    if (password == null || !mounted) return;
    if (password.isEmpty) {
      setState(() => _error = 'Enter your password to delete');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await SupabaseService().deleteLedgerEntry(widget.entry!.id, password);
      if (mounted) Navigator.pop(context, 'deleted');
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(now.year - 5),
      lastDate: now,
    );
    if (d != null) {
      // Keep the current time of day so entries on the same date stay in order.
      setState(() => _date = DateTime(d.year, d.month, d.day, now.hour, now.minute, now.second));
    }
  }

  Future<void> _save() async {
    final amount = double.tryParse(_amountCtrl.text.trim()) ?? 0;
    if (amount <= 0) {
      setState(() => _error = 'Enter an amount');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      if (_editing) {
        await SupabaseService().editLedgerEntry(widget.entry!.id, amount: amount, notes: _notesCtrl.text.trim(), date: _date);
      } else {
        await SupabaseService().addLedgerQuickEntry(
          customerId: widget.customer.id,
          type: widget.isGive ? 'give' : 'received',
          amount: amount,
          notes: _notesCtrl.text.trim(),
          date: _date,
          photoPath: _photo?.path,
        );
      }
      if (mounted) Navigator.pop(context, 'saved');
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = _editing
        ? (widget.isGive ? 'Edit · Given' : 'Edit · Received')
        : (widget.isGive ? 'You gave' : 'You received');
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '$title · ${widget.customer.name}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: _color),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _amountCtrl,
              autofocus: !_editing,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}'))],
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: _color),
              decoration: const InputDecoration(labelText: 'Amount', prefixText: '₹ ', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notesCtrl,
              maxLines: 2,
              maxLength: 300,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Notes (optional)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 4),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _saving ? null : _pickDate,
                    icon: const Icon(Icons.calendar_today_outlined, size: 18),
                    label: Text(DateFormat('dd MMM yyyy').format(_date)),
                    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                  ),
                ),
                if (!_editing) ...[
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _saving
                          ? null
                          : () async {
                              final p = await pickPhoto(context, title: 'Add photo (optional)');
                              if (p != null && mounted) setState(() => _photo = p);
                            },
                      icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                      label: Text(_photo == null ? 'Add photo' : 'Change photo'),
                      style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    ),
                  ),
                ],
              ],
            ),
            if (_photo != null) ...[
              const SizedBox(height: 10),
              Stack(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      height: 140,
                      width: double.infinity,
                      color: Colors.white,
                      child: Image.file(File(_photo!.path), fit: BoxFit.contain),
                    ),
                  ),
                  Positioned(
                    top: 4,
                    right: 4,
                    child: IconButton.filledTonal(
                      tooltip: 'Remove photo',
                      onPressed: _saving ? null : () => setState(() => _photo = null),
                      icon: const Icon(Icons.close_rounded, size: 18),
                    ),
                  ),
                ],
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: const TextStyle(color: AppColors.danger, fontSize: 12.5)),
            ],
            const SizedBox(height: 14),
            SizedBox(
              height: 50,
              child: FilledButton(
                onPressed: _saving ? null : _save,
                style: FilledButton.styleFrom(
                  backgroundColor: _color,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: _saving
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : Text(_editing ? 'Save changes' : (widget.isGive ? 'Save · Give' : 'Save · Received'),
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
              ),
            ),
            if (_editing) ...[
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: _saving ? null : _delete,
                icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                label: const Text('Delete entry', style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w700)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

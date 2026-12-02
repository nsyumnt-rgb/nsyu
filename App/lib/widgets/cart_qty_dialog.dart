import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Asks for a cart quantity. Returns the new quantity (0 = remove from cart),
/// or null when cancelled. [max] is the stock limit, if any.
Future<int?> showCartQtyDialog(
  BuildContext context, {
  required String productName,
  required int current,
  int? max,
}) {
  final ctrl = TextEditingController(text: current > 0 ? '$current' : '1');
  ctrl.selection = TextSelection(baseOffset: 0, extentOffset: ctrl.text.length);
  final formKey = GlobalKey<FormState>();

  return showDialog<int>(
    context: context,
    builder: (ctx) {
      void submit() {
        if (formKey.currentState?.validate() ?? false) {
          Navigator.pop(ctx, int.parse(ctrl.text.trim()));
        }
      }

      return AlertDialog(
        title: const Text('Quantity'),
        content: Form(
          key: formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(productName, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 12),
              TextFormField(
                controller: ctrl,
                autofocus: true,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                decoration: InputDecoration(
                  labelText: 'Quantity',
                  helperText: max != null ? '$max in stock' : null,
                  isDense: true,
                ),
                validator: (v) {
                  final n = int.tryParse((v ?? '').trim());
                  if (n == null || n < 1) return 'Enter a number of 1 or more';
                  if (max != null && n > max) return 'Only $max in stock';
                  return null;
                },
                onFieldSubmitted: (_) => submit(),
              ),
            ],
          ),
        ),
        actions: [
          if (current > 0)
            TextButton(
              onPressed: () => Navigator.pop(ctx, 0),
              child: const Text('Remove', style: TextStyle(color: Colors.red)),
            ),
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: submit, child: const Text('Update')),
        ],
      );
    },
  );
}

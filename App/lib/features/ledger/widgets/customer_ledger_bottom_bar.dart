import 'package:flutter/material.dart';

import '../../../theme/app_theme.dart';

/// Ledger actions: "Received" (customer paid you) and "Give" (you gave).
class CustomerLedgerBottomBar extends StatelessWidget {
  final VoidCallback onReceived;
  final VoidCallback onGive;

  const CustomerLedgerBottomBar({
    super.key,
    required this.onReceived,
    required this.onGive,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: const Border(top: BorderSide(color: AppColors.border)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 10,
            offset: const Offset(0, -3),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            Expanded(
              child: _ActionButton(
                label: 'Received',
                icon: Icons.arrow_downward_rounded,
                color: AppColors.success,
                onTap: onReceived,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _ActionButton(
                label: 'Give',
                icon: Icons.arrow_upward_rounded,
                color: AppColors.danger,
                onTap: onGive,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  const _ActionButton({required this.label, required this.icon, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 48,
      child: FilledButton.icon(
        onPressed: onTap,
        icon: Icon(icon, size: 18),
        label: Text(label, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800)),
        style: FilledButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        ),
      ),
    );
  }
}

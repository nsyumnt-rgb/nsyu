import 'package:flutter/material.dart';

import '../../../theme/app_theme.dart';

/// Logo, app name and a one-line subtitle for the sign-in screen.
class LoginHeaderWidget extends StatelessWidget {
  final String subtitle;
  const LoginHeaderWidget({super.key, this.subtitle = 'Sign in to continue'});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 64,
          height: 64,
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.border),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(11),
            child: Image.asset(
              'assets/nsyu_logo.png',
              fit: BoxFit.contain,
              errorBuilder: (_, __, ___) =>
                  const Center(child: Icon(Icons.storefront_rounded, size: 34, color: AppColors.brand600)),
            ),
          ),
        ),
        const SizedBox(height: 14),
        const Text(
          'NSYU Business',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: AppColors.forest, letterSpacing: -0.4),
        ),
        const SizedBox(height: 4),
        Text(subtitle, style: const TextStyle(fontSize: 14, color: AppColors.textSecondary)),
      ],
    );
  }
}

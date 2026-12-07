import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../navigation/app_tabs.dart';
import '../providers/notifications_provider.dart';
import '../screens/notifications_screen.dart';
import '../theme/app_theme.dart';
import 'app_menu_drawer.dart';

/// Shared top of every list page, in the website's Topbar style:
/// white bar with a hairline border, menu (or back) button, forest title,
/// muted subtitle and round icon actions. [bottom] holds search/filters.
class TabTopBar extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final Widget? bottom;

  const TabTopBar({super.key, required this.title, this.subtitle, this.actions = const [], this.bottom});

  @override
  Widget build(BuildContext context) {
    final inShell = ShellScope.maybeOf(context) != null;
    final canPop = !inShell && Navigator.of(context).canPop();
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(bottom: BorderSide(color: AppColors.border)),
      ),
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(4, 6, 10, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  IconButton(
                    tooltip: canPop ? 'Back' : 'Menu',
                    icon: Icon(canPop ? Icons.arrow_back_rounded : Icons.menu_rounded, size: 24, color: AppColors.forest),
                    onPressed: canPop ? () => Navigator.of(context).maybePop() : () => AppMenuDrawer.show(context),
                  ),
                  const SizedBox(width: 2),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: AppColors.forest,
                            letterSpacing: -0.3,
                          ),
                        ),
                        if (subtitle != null && subtitle!.isNotEmpty)
                          Text(
                            subtitle!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                          ),
                      ],
                    ),
                  ),
                  for (final a in actions) ...[const SizedBox(width: 6), a],
                ],
              ),
              if (bottom != null) ...[
                const SizedBox(height: 8),
                Padding(padding: const EdgeInsets.only(left: 12, right: 2), child: bottom!),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Round slate icon button used in the top bar (44px touch target).
class TopBarIconButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final int badge;
  final bool active;

  const TopBarIconButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.badge = 0,
    this.active = false,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkResponse(
        onTap: onTap,
        radius: 24,
        child: SizedBox(
          width: 40,
          height: 40,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: active ? AppColors.brand50 : AppColors.slate100,
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, size: 19, color: active ? AppColors.brand700 : AppColors.ink700),
              ),
              if (badge > 0)
                Positioned(
                  top: -1,
                  right: -1,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4.5, vertical: 1.5),
                    constraints: const BoxConstraints(minWidth: 17),
                    decoration: BoxDecoration(
                      color: const Color(0xFFE11D48),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.white, width: 1.5),
                    ),
                    child: Text(
                      badge > 99 ? '99+' : '$badge',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w800, height: 1.1),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Notification bell with the unread count, opening Notifications.
class NotificationBellButton extends StatelessWidget {
  const NotificationBellButton({super.key});

  @override
  Widget build(BuildContext context) {
    final unread = context.watch<NotificationsProvider>().unreadCount;
    return TopBarIconButton(
      icon: Icons.notifications_outlined,
      tooltip: 'Notifications',
      badge: unread,
      onTap: () {
        final notifs = context.read<NotificationsProvider>();
        Navigator.of(context)
            .push(MaterialPageRoute(builder: (_) => const NotificationsScreen()))
            .then((_) => notifs.fetchUnreadCount());
      },
    );
  }
}

/// Website search input: canvas fill, hairline border, clear button.
class AppSearchField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onChanged;
  final bool autofocus;

  const AppSearchField({
    super.key,
    required this.controller,
    required this.hint,
    required this.onChanged,
    this.autofocus = false,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 44,
      child: TextField(
        controller: controller,
        autofocus: autofocus,
        onChanged: onChanged,
        textInputAction: TextInputAction.search,
        style: const TextStyle(fontSize: 14, color: AppColors.forest),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(fontSize: 13, color: AppColors.slate400),
          prefixIcon: const Icon(Icons.search_rounded, size: 20, color: AppColors.textSecondary),
          suffixIcon: ValueListenableBuilder<TextEditingValue>(
            valueListenable: controller,
            builder: (_, v, __) => v.text.isEmpty
                ? const SizedBox.shrink()
                : IconButton(
                    tooltip: 'Clear',
                    icon: const Icon(Icons.close_rounded, size: 18, color: AppColors.textSecondary),
                    onPressed: () {
                      controller.clear();
                      onChanged('');
                    },
                  ),
          ),
          filled: true,
          fillColor: AppColors.bg,
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(vertical: 12),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(AppRadius.md),
            borderSide: const BorderSide(color: AppColors.border),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(AppRadius.md),
            borderSide: const BorderSide(color: AppColors.brand500, width: 1.4),
          ),
        ),
      ),
    );
  }
}

/// Date ranges used by the list pages' period filter.
class Period {
  static const today = 'Today';
  static const week = 'This Week';
  static const month = 'This Month';
  static const quarter = 'Last 3 Months';
  static const all = 'All Time';
  static const values = [today, week, month, quarter, all];

  /// Whether [d] falls inside [period] (local time).
  static bool contains(String period, DateTime d) {
    final now = DateTime.now();
    final day = DateTime(now.year, now.month, now.day);
    final local = d.toLocal();
    switch (period) {
      case today:
        return !local.isBefore(day);
      case week:
        return !local.isBefore(day.subtract(Duration(days: now.weekday - 1)));
      case month:
        return !local.isBefore(DateTime(now.year, now.month));
      case quarter:
        return !local.isBefore(DateTime(now.year, now.month - 2));
      default:
        return true;
    }
  }
}

/// White pill showing the chosen period; opens a picker.
class PeriodPill extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;
  final double height;

  const PeriodPill({super.key, required this.value, required this.onChanged, this.height = 36});

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      initialValue: value,
      tooltip: 'Period',
      onSelected: onChanged,
      itemBuilder: (_) => [for (final p in Period.values) PopupMenuItem(value: p, child: Text(p))],
      child: Container(
        height: height,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: value == Period.all ? AppColors.border : AppColors.brand200),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.calendar_today_outlined, size: 13, color: AppColors.brand700),
            const SizedBox(width: 6),
            Text(value, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.forest)),
            const Icon(Icons.keyboard_arrow_down_rounded, size: 16, color: AppColors.textSecondary),
          ],
        ),
      ),
    );
  }
}

/// "12 results" line above a list, with an optional trailing widget.
class ListCaption extends StatelessWidget {
  final String text;
  final Widget? trailing;

  const ListCaption(this.text, {super.key, this.trailing});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: Row(
        children: [
          Expanded(
            child: Text(
              text.toUpperCase(),
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
                color: AppColors.textSecondary,
              ),
            ),
          ),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}

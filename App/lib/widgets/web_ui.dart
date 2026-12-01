import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Mobile versions of the website's building blocks (web/src/components):
/// PageHead, stat tiles, status pills, list cards and filter chips.
/// Same tokens as the website, laid out for touch: 44px+ targets, cards
/// instead of table rows, one column.

enum Tone { brand, success, warning, danger, info, neutral }

class _ToneColors {
  final Color fg;
  final Color bg;
  final Color border;
  const _ToneColors(this.fg, this.bg, this.border);
}

_ToneColors _tone(Tone t) {
  switch (t) {
    case Tone.brand:
      return const _ToneColors(AppColors.brand700, AppColors.brand50, AppColors.brand200);
    case Tone.success:
      return const _ToneColors(Color(0xFF047857), Color(0xFFECFDF5), Color(0xFFA7F3D0));
    case Tone.warning:
      return const _ToneColors(Color(0xFFB45309), Color(0xFFFFFBEB), Color(0xFFFDE68A));
    case Tone.danger:
      return const _ToneColors(Color(0xFFBE123C), Color(0xFFFFF1F2), Color(0xFFFECDD3));
    case Tone.info:
      return const _ToneColors(Color(0xFF0369A1), Color(0xFFF0F9FF), Color(0xFFBAE6FD));
    case Tone.neutral:
      return const _ToneColors(AppColors.ink600, AppColors.slate100, AppColors.border);
  }
}

/// Website `PageHead`: forest title, muted subtitle, actions on the right.
class PageHead extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final EdgeInsetsGeometry padding;

  const PageHead({
    super.key,
    required this.title,
    this.subtitle,
    this.actions = const [],
    this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 8),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppTextStyles.heading),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    subtitle!,
                    style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.35),
                  ),
                ],
              ],
            ),
          ),
          if (actions.isNotEmpty) ...[
            const SizedBox(width: 12),
            Row(mainAxisSize: MainAxisSize.min, children: actions),
          ],
        ],
      ),
    );
  }
}

/// Website KPI tile: label, big number, optional icon and hint.
class StatTile extends StatelessWidget {
  final String label;
  final String value;
  final IconData? icon;
  final String? hint;
  final Tone tone;
  final VoidCallback? onTap;

  const StatTile({
    super.key,
    required this.label,
    required this.value,
    this.icon,
    this.hint,
    this.tone = Tone.brand,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = _tone(tone);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.card),
        child: Ink(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(AppRadius.card),
            border: Border.all(color: AppColors.border),
            boxShadow: AppShadows.card,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                    ),
                  ),
                  if (icon != null)
                    Container(
                      width: 30,
                      height: 30,
                      decoration: BoxDecoration(color: c.bg, borderRadius: BorderRadius.circular(9)),
                      child: Icon(icon, size: 16, color: c.fg),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  value,
                  style: const TextStyle(
                    fontSize: 21,
                    fontWeight: FontWeight.w800,
                    color: AppColors.forest,
                    letterSpacing: -0.5,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ),
              if (hint != null) ...[
                const SizedBox(height: 2),
                Text(
                  hint!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: c.fg),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Website status pill (rounded-full, tinted).
class Pill extends StatelessWidget {
  final String label;
  final Tone tone;
  final IconData? icon;

  const Pill(this.label, {super.key, this.tone = Tone.neutral, this.icon});

  @override
  Widget build(BuildContext context) {
    final c = _tone(tone);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: c.bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: c.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 12, color: c.fg),
            const SizedBox(width: 4),
          ],
          Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.fg, height: 1.2)),
        ],
      ),
    );
  }
}

/// One table row rebuilt as a phone card: leading thumb, title + meta lines,
/// value on the right, optional pills and footer actions.
class ListCard extends StatelessWidget {
  final Widget? leading;
  final String title;
  final String? subtitle;
  final List<Widget> meta;
  final String? value;
  final String? valueCaption;
  final Color? valueColor;

  /// Small action shown just under the value (e.g. a WhatsApp button).
  final Widget? valueAction;
  final List<Widget> footer;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry margin;

  const ListCard({
    super.key,
    required this.title,
    this.leading,
    this.subtitle,
    this.meta = const [],
    this.value,
    this.valueCaption,
    this.valueColor,
    this.valueAction,
    this.footer = const [],
    this.onTap,
    this.margin = const EdgeInsets.only(bottom: 10),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: margin,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppRadius.card),
          child: Ink(
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(AppRadius.card),
              border: Border.all(color: AppColors.border),
              boxShadow: AppShadows.soft,
            ),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (leading != null) ...[leading!, const SizedBox(width: 12)],
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: AppColors.forest,
                                height: 1.25,
                              ),
                            ),
                            if (subtitle != null && subtitle!.isNotEmpty) ...[
                              const SizedBox(height: 3),
                              Text(
                                subtitle!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                              ),
                            ],
                            if (meta.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Wrap(spacing: 6, runSpacing: 6, children: meta),
                            ],
                          ],
                        ),
                      ),
                      if (value != null) ...[
                        const SizedBox(width: 10),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              value!,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                color: valueColor ?? AppColors.forest,
                                fontFeatures: const [FontFeature.tabularFigures()],
                              ),
                            ),
                            if (valueCaption != null)
                              Text(valueCaption!, style: const TextStyle(fontSize: 11, color: AppColors.textSecondary)),
                            if (valueAction != null) ...[const SizedBox(height: 6), valueAction!],
                          ],
                        ),
                      ],
                    ],
                  ),
                  if (footer.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    const Divider(height: 1),
                    const SizedBox(height: 8),
                    Row(children: footer),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Horizontal filter chips like the website's segmented filters.
class FilterChipsRow<T> extends StatelessWidget {
  final List<T> values;
  final T selected;
  final String Function(T) label;
  final ValueChanged<T> onSelected;
  final EdgeInsetsGeometry padding;

  const FilterChipsRow({
    super.key,
    required this.values,
    required this.selected,
    required this.label,
    required this.onSelected,
    this.padding = const EdgeInsets.symmetric(horizontal: 16),
  });

  @override
  Widget build(BuildContext context) {
    // Left-aligned even when the chips are narrower than the screen.
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: padding,
        child: Row(
          children: [
            for (final v in values)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(label(v)),
                  selected: v == selected,
                  showCheckmark: false,
                  onSelected: (_) => onSelected(v),
                  selectedColor: AppColors.forest,
                  backgroundColor: AppColors.surface,
                  labelStyle: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: v == selected ? Colors.white : AppColors.ink700,
                  ),
                  side: BorderSide(color: v == selected ? AppColors.forest : AppColors.border),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Small square thumbnail used by list cards (image or initials).
class ListThumb extends StatelessWidget {
  final String? imageUrl;
  final String fallbackText;
  final double size;

  const ListThumb({super.key, this.imageUrl, required this.fallbackText, this.size = 48});

  @override
  Widget build(BuildContext context) {
    final initials = fallbackText.trim().isEmpty
        ? '?'
        : fallbackText.trim().split(RegExp(r'\s+')).take(2).map((w) => w[0].toUpperCase()).join();
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Container(
        width: size,
        height: size,
        color: AppColors.brand50,
        alignment: Alignment.center,
        child: imageUrl != null && imageUrl!.isNotEmpty
            ? Image.network(
                imageUrl!,
                width: size,
                height: size,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => _initials(initials),
              )
            : _initials(initials),
      ),
    );
  }

  Widget _initials(String t) => Text(
        t,
        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: AppColors.brand700),
      );
}

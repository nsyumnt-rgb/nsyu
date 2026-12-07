import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../config/supabase_config.dart';
import '../../services/business_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/photo_picker.dart';
import 'business_ui.dart';

/// Product categories with every field the website shows: picture (PNG),
/// icon, name, alias, product count, status and actions (edit, picture,
/// delete). Same data and endpoints as the website.
class CategoriesScreen extends StatefulWidget {
  const CategoriesScreen({super.key});

  @override
  State<CategoriesScreen> createState() => _CategoriesScreenState();
}

const _iconChoices = ['📦', '🔌', '🔋', '🎧', '📱', '⌚', '🔊', '🛡️', '💡', '🧰', '🖱️', '⌨️'];

class _CategoriesScreenState extends State<CategoriesScreen> {
  final _svc = BusinessService();
  Future<List<Map<String, dynamic>>>? _future;
  String _q = '';
  int? _uploading;

  @override
  void initState() {
    super.initState();
    _future = _svc.categories();
  }

  Future<void> _reload() async {
    final f = _svc.categories();
    setState(() => _future = f);
    await f.catchError((_) => <Map<String, dynamic>>[]);
  }

  static int _id(Map<String, dynamic> c) => (c['id'] as num).toInt();

  static String? _imageUrl(Map<String, dynamic> c) {
    final raw = (c['image_url'] ?? c['imageUrl'])?.toString().trim() ?? '';
    if (raw.isEmpty) return null;
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return raw.startsWith('/') ? '$origin$raw' : '$origin/$raw';
  }

  static String _icon(Map<String, dynamic> c) {
    final i = c['icon']?.toString().trim() ?? '';
    return i.isEmpty ? '📦' : i;
  }

  static int _count(Map<String, dynamic> c) {
    final v = c['product_count'] ?? c['productCount'] ?? (c['products'] is List ? (c['products'] as List).length : 0);
    return v is num ? v.toInt() : int.tryParse('$v') ?? 0;
  }

  /// Add or edit: name, alias and icon (alias left empty is worked out by the server).
  Future<void> _edit([Map<String, dynamic>? c]) async {
    final name = TextEditingController(text: c?['name']?.toString() ?? '');
    final alias = TextEditingController(text: c?['alias']?.toString() ?? '');
    var icon = c == null ? '📦' : _icon(c);
    final iconCtrl = TextEditingController(text: icon);

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          title: Text(c == null ? 'New category' : 'Edit category'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              TextField(
                controller: name,
                autofocus: c == null,
                textCapitalization: TextCapitalization.words,
                decoration: bizInput('Category name'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: alias,
                maxLength: 6,
                textCapitalization: TextCapitalization.characters,
                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9]'))],
                decoration: bizInput('Alias', hint: 'e.g. CH, CB — leave empty for automatic'),
              ),
              const SizedBox(height: 4),
              const Text('Icon', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.textSecondary)),
              const SizedBox(height: 6),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final e in _iconChoices)
                  InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => setD(() {
                      icon = e;
                      iconCtrl.text = e;
                    }),
                    child: Container(
                      width: 38,
                      height: 38,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: icon == e ? AppColors.emerald.withValues(alpha: 0.12) : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: icon == e ? AppColors.emerald : AppColors.border),
                      ),
                      child: Text(e, style: const TextStyle(fontSize: 18)),
                    ),
                  ),
              ]),
              const SizedBox(height: 10),
              TextField(
                controller: iconCtrl,
                maxLength: 4,
                onChanged: (v) => setD(() => icon = v.trim()),
                decoration: bizInput('Or type any emoji'),
              ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.emerald),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    final n = name.text.trim();
    if (saved != true || n.isEmpty || !mounted) return;
    final a = alias.text.trim().toUpperCase();
    final ic = iconCtrl.text.trim().isEmpty ? '📦' : iconCtrl.text.trim();
    try {
      if (c == null) {
        await _svc.createCategory(n, alias: a, icon: ic);
      } else {
        await _svc.updateCategory(_id(c), name: n, alias: a, icon: ic);
      }
      if (!mounted) return;
      bizToast(context, c == null ? 'Category added' : 'Category saved');
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  Future<void> _uploadImage(Map<String, dynamic> c) async {
    final photo = await pickPhoto(context, title: _imageUrl(c) == null ? 'Upload PNG / image' : 'Change PNG / image');
    if (photo == null || !mounted) return;
    setState(() => _uploading = _id(c));
    try {
      await _svc.uploadCategoryImage(_id(c), photo.path);
      if (!mounted) return;
      bizToast(context, 'Picture saved');
      await _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    } finally {
      if (mounted) setState(() => _uploading = null);
    }
  }

  Future<void> _setStatus(Map<String, dynamic> c, bool active) async {
    try {
      await _svc.setCategoryStatus(_id(c), active);
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  Future<void> _delete(Map<String, dynamic> c) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete category?'),
        content: Text('“${c['name']}” will be removed. Products in it keep their data.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: AppColors.danger), onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _svc.deleteCategory(_id(c));
      if (!mounted) return;
      bizToast(context, 'Category deleted');
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: bizAppBar('Categories'),
      floatingActionButton: KeyboardHiddenFab(child: FloatingActionButton.extended(
        backgroundColor: AppColors.emerald,
        foregroundColor: Colors.white,
        onPressed: () => _edit(),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Category'),
      )),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            onChanged: (v) => setState(() => _q = v.toLowerCase()),
            decoration: bizInput('Search name or alias', icon: Icons.search_rounded),
          ),
        ),
        Expanded(
          child: BizListBody<Map<String, dynamic>>(
            future: _future,
            onRefresh: _reload,
            empty: const BizState(icon: Icons.category_rounded, title: 'No categories yet', text: 'Add categories to group your products.'),
            builder: (items) {
              final list = items
                  .where((c) => '${c['name']}'.toLowerCase().contains(_q) || '${c['alias'] ?? ''}'.toLowerCase().contains(_q))
                  .toList();
              return ListView.builder(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                itemCount: list.length + 1,
                itemBuilder: (_, i) {
                  if (i == 0) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8, left: 2),
                      child: Text('Showing ${list.length} of ${items.length} categories',
                          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                    );
                  }
                  return _card(list[i - 1]);
                },
              );
            },
          ),
        ),
      ]),
    );
  }

  Widget _card(Map<String, dynamic> c) {
    final active = c['status'] != 'inactive';
    final img = _imageUrl(c);
    final uploading = _uploading == _id(c);
    return BizCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 8, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // Image / PNG — tap to upload or change
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: uploading ? null : () => _uploadImage(c),
            child: Container(
              width: 60,
              height: 60,
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: img == null ? const Color(0xFFCBD5E1) : AppColors.border),
              ),
              child: uploading
                  ? const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))
                  : img == null
                      ? const Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Icon(Icons.upload_rounded, size: 18, color: AppColors.slate400),
                          Text('No PNG', style: TextStyle(fontSize: 9.5, color: AppColors.slate400, fontWeight: FontWeight.w600)),
                        ])
                      : Image.network(img, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.broken_image_outlined)),
            ),
          ),
          const SizedBox(width: 10),
          // Icon
          Container(
            width: 38,
            height: 38,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.border),
            ),
            child: Text(_icon(c), style: const TextStyle(fontSize: 19)),
          ),
          const SizedBox(width: 10),
          // Category name
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${c['name']}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: AppColors.textPrimary)),
              const SizedBox(height: 2),
              Text('ID: #${c['id']}', style: const TextStyle(fontSize: 11, color: AppColors.slate400)),
            ]),
          ),
          // Actions
          IconButton(
            tooltip: 'Edit name, alias & icon',
            visualDensity: VisualDensity.compact,
            onPressed: () => _edit(c),
            icon: const Icon(Icons.edit_outlined, size: 20, color: AppColors.blue600),
          ),
          IconButton(
            tooltip: 'Delete',
            visualDensity: VisualDensity.compact,
            onPressed: () => _delete(c),
            icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.danger),
          ),
        ]),
        const SizedBox(height: 10),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          _field('Alias', _chip('${c['alias'] ?? ''}'.isEmpty ? '—' : '${c['alias']}', const Color(0xFF064E3B), const Color(0xFFD1FAE5), mono: true)),
          const SizedBox(width: 12),
          _field('Products', _chip(_count(c) == 1 ? '1 product' : '${_count(c)} products', const Color(0xFF1D4ED8), const Color(0xFFEFF6FF))),
          const Spacer(),
          _field(
            'Status',
            Row(mainAxisSize: MainAxisSize.min, children: [
              _chip(active ? 'Active' : 'Inactive', active ? const Color(0xFF065F46) : const Color(0xFF475569),
                  active ? const Color(0xFFECFDF5) : const Color(0xFFF1F5F9)),
              SizedBox(
                height: 30,
                child: Transform.scale(
                  scale: 0.8,
                  child: Switch.adaptive(value: active, activeTrackColor: AppColors.emerald, onChanged: (v) => _setStatus(c, v)),
                ),
              ),
            ]),
          ),
        ]),
        const SizedBox(height: 4),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 6)),
            onPressed: uploading ? null : () => _uploadImage(c),
            icon: const Icon(Icons.image_outlined, size: 17),
            label: Text(img == null ? 'Upload PNG' : 'Change PNG', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
          ),
        ),
      ]),
    );
  }

  Widget _field(String label, Widget child) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label.toUpperCase(),
            style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, letterSpacing: 0.6, color: AppColors.slate400)),
        const SizedBox(height: 3),
        SizedBox(height: 30, child: Align(alignment: Alignment.centerLeft, widthFactor: 1, child: child)),
      ]);

  Widget _chip(String text, Color fg, Color bg, {bool mono = false}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
        child: Text(text,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w800,
              color: fg,
              fontFamily: mono ? 'monospace' : null,
            )),
      );
}

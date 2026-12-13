import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../config/supabase_config.dart';
import '../../services/business_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/photo_picker.dart';
import 'business_ui.dart';

/// Parent-Child expandable Categories & Subcategories screen matching the website:
/// - Category row first -> click arrow to expand Subcategories underneath
/// - Each Category & Subcategory maintains its own image (PNG/JPG), icon, alias,
///   product count, Active/Inactive status, and separate Edit / Delete actions.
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
  int? _uploadingCat;
  int? _uploadingSub;
  final Set<int> _expandedIds = {};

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

  static int _id(Map<String, dynamic> m) => (m['id'] as num).toInt();

  static String? _imageUrl(Map<String, dynamic> m) {
    final raw = (m['image_url'] ?? m['imageUrl'])?.toString().trim() ?? '';
    if (raw.isEmpty) return null;
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    final origin = SupabaseConfig.apiUrl.replaceFirst(RegExp(r'/api/?$'), '');
    return raw.startsWith('/') ? '$origin$raw' : '$origin/$raw';
  }

  static String _icon(Map<String, dynamic> m) {
    final i = m['icon']?.toString().trim() ?? '';
    return i.isEmpty ? '📦' : i;
  }

  static int _count(Map<String, dynamic> m) {
    final v = m['product_count'] ?? m['productCount'] ?? (m['products'] is List ? (m['products'] as List).length : 0);
    return v is num ? v.toInt() : int.tryParse('$v') ?? 0;
  }

  static List<Map<String, dynamic>> _subcategoriesOf(Map<String, dynamic> c) {
    final raw = c['subcategories'];
    if (raw is! List) return const [];
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  /// Add or edit a Category (or Subcategory when [parentCategory] is non-null).
  Future<void> _editEntity({
    Map<String, dynamic>? entity,
    Map<String, dynamic>? parentCategory,
  }) async {
    final isSub = parentCategory != null;
    final name = TextEditingController(text: entity?['name']?.toString() ?? '');
    final alias = TextEditingController(text: entity?['alias']?.toString() ?? '');
    var icon = entity == null ? (isSub ? '🏷️' : '📦') : _icon(entity);
    final iconCtrl = TextEditingController(text: icon);

    final title = isSub
        ? (entity == null ? 'New subcategory in ${parentCategory['name']}' : 'Edit subcategory')
        : (entity == null ? 'New category' : 'Edit category');

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          title: Text(title, style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800)),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              TextField(
                controller: name,
                autofocus: entity == null,
                textCapitalization: TextCapitalization.words,
                decoration: bizInput(isSub ? 'Subcategory name' : 'Category name'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: alias,
                maxLength: 6,
                textCapitalization: TextCapitalization.characters,
                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9]'))],
                decoration: bizInput('Alias', hint: 'e.g. SPH, CH — leave empty for auto'),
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
    final ic = iconCtrl.text.trim().isEmpty ? (isSub ? '🏷️' : '📦') : iconCtrl.text.trim();
    try {
      if (isSub) {
        final parentId = _id(parentCategory);
        if (entity == null) {
          await _svc.createSubcategory(categoryId: parentId, name: n, alias: a, icon: ic);
          _expandedIds.add(parentId);
        } else {
          await _svc.updateSubcategory(_id(entity), name: n, alias: a, icon: ic, categoryId: parentId);
        }
      } else {
        if (entity == null) {
          await _svc.createCategory(n, alias: a, icon: ic);
        } else {
          await _svc.updateCategory(_id(entity), name: n, alias: a, icon: ic);
        }
      }
      if (!mounted) return;
      bizToast(
        context,
        isSub ? (entity == null ? 'Subcategory added' : 'Subcategory saved') : (entity == null ? 'Category added' : 'Category saved'),
      );
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  Future<void> _uploadCategoryImage(Map<String, dynamic> c) async {
    final photo = await pickPhoto(context, title: _imageUrl(c) == null ? 'Upload PNG / image' : 'Change PNG / image');
    if (photo == null || !mounted) return;
    setState(() => _uploadingCat = _id(c));
    try {
      await _svc.uploadCategoryImage(_id(c), photo.path);
      if (!mounted) return;
      bizToast(context, 'Category picture saved');
      await _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    } finally {
      if (mounted) setState(() => _uploadingCat = null);
    }
  }

  Future<void> _uploadSubcategoryImage(Map<String, dynamic> s) async {
    final photo = await pickPhoto(context, title: _imageUrl(s) == null ? 'Upload Subcategory PNG / image' : 'Change Subcategory PNG / image');
    if (photo == null || !mounted) return;
    setState(() => _uploadingSub = _id(s));
    try {
      await _svc.uploadSubcategoryImage(_id(s), photo.path);
      if (!mounted) return;
      bizToast(context, 'Subcategory picture saved');
      await _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    } finally {
      if (mounted) setState(() => _uploadingSub = null);
    }
  }

  Future<void> _setCatStatus(Map<String, dynamic> c, bool active) async {
    try {
      await _svc.setCategoryStatus(_id(c), active);
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  Future<void> _setSubStatus(Map<String, dynamic> s, bool active) async {
    try {
      await _svc.setSubcategoryStatus(_id(s), active);
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  Future<void> _deleteCategory(Map<String, dynamic> c) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete category?'),
        content: Text('“${c['name']}” and its subcategory links will be removed. Products keep their data.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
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

  Future<void> _deleteSubcategory(Map<String, dynamic> s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete subcategory?'),
        content: Text('“${s['name']}” will be removed. Products keep their parent category.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _svc.deleteSubcategory(_id(s));
      if (!mounted) return;
      bizToast(context, 'Subcategory deleted');
      _reload();
    } catch (e) {
      if (mounted) bizToast(context, '$e', ok: false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: bizAppBar('Categories & Subcategories'),
      floatingActionButton: KeyboardHiddenFab(
        child: FloatingActionButton.extended(
          backgroundColor: AppColors.emerald,
          foregroundColor: Colors.white,
          onPressed: () => _editEntity(),
          icon: const Icon(Icons.add_rounded),
          label: const Text('Add Category'),
        ),
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            onChanged: (v) => setState(() => _q = v.toLowerCase()),
            decoration: bizInput('Search category, subcategory or alias', icon: Icons.search_rounded),
          ),
        ),
        Expanded(
          child: BizListBody<Map<String, dynamic>>(
            future: _future,
            onRefresh: _reload,
            empty: const BizState(
              icon: Icons.category_rounded,
              title: 'No categories yet',
              text: 'Add categories and expand them to organize subcategories.',
            ),
            builder: (items) {
              final list = items.where((c) {
                if (_q.isEmpty) return true;
                final catMatch =
                    '${c['name']}'.toLowerCase().contains(_q) || '${c['alias'] ?? ''}'.toLowerCase().contains(_q);
                if (catMatch) return true;
                return _subcategoriesOf(c).any(
                  (s) => '${s['name']}'.toLowerCase().contains(_q) || '${s['alias'] ?? ''}'.toLowerCase().contains(_q),
                );
              }).toList();
              return ListView.builder(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                itemCount: list.length + 1,
                itemBuilder: (_, i) {
                  if (i == 0) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8, left: 2),
                      child: Text(
                        'Showing ${list.length} of ${items.length} categories · Tap arrow to view subcategories',
                        style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                      ),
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
    final id = _id(c);
    final active = c['status'] != 'inactive';
    final img = _imageUrl(c);
    final uploading = _uploadingCat == id;
    final subs = _subcategoriesOf(c);
    final isExpanded = _expandedIds.contains(id);

    return BizCard(
      padding: const EdgeInsets.fromLTRB(10, 12, 10, 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // ── Main Parent Category Row ──
        Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: () => setState(() {
              if (!_expandedIds.remove(id)) _expandedIds.add(id);
            }),
            child: Container(
              width: 30,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: isExpanded ? const Color(0xFFECFDF5) : const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: isExpanded ? const Color(0xFF6EE7B7) : AppColors.border),
              ),
              child: Icon(
                isExpanded ? Icons.keyboard_arrow_down_rounded : Icons.keyboard_arrow_right_rounded,
                size: 20,
                color: isExpanded ? AppColors.emerald : AppColors.textSecondary,
              ),
            ),
          ),
          const SizedBox(width: 8),
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: uploading ? null : () => _uploadCategoryImage(c),
            child: Container(
              width: 54,
              height: 54,
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: img == null ? const Color(0xFFCBD5E1) : AppColors.border),
              ),
              child: uploading
                  ? const Center(child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                  : img == null
                      ? Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Text(_icon(c), style: const TextStyle(fontSize: 18)),
                          const Text('No PNG', style: TextStyle(fontSize: 8.5, color: AppColors.slate400, fontWeight: FontWeight.w600)),
                        ])
                      : Image.network(img, fit: BoxFit.cover, errorBuilder: (_, __, ___) => Center(child: Text(_icon(c)))),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: InkWell(
              onTap: () => setState(() {
                if (!_expandedIds.remove(id)) _expandedIds.add(id);
              }),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  '${c['name']}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: AppColors.textPrimary),
                ),
                const SizedBox(height: 2),
                Text(
                  '${subs.length} ${subs.length == 1 ? 'Subcategory' : 'Subcategories'} · ${_count(c)} Products',
                  style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary, fontWeight: FontWeight.w600),
                ),
              ]),
            ),
          ),
          IconButton(
            tooltip: 'Add Subcategory',
            visualDensity: VisualDensity.compact,
            onPressed: () => _editEntity(parentCategory: c),
            icon: const Icon(Icons.add_circle_outline_rounded, size: 20, color: AppColors.emerald),
          ),
          IconButton(
            tooltip: 'Edit category',
            visualDensity: VisualDensity.compact,
            onPressed: () => _editEntity(entity: c),
            icon: const Icon(Icons.edit_outlined, size: 19, color: AppColors.blue600),
          ),
          IconButton(
            tooltip: 'Delete category',
            visualDensity: VisualDensity.compact,
            onPressed: () => _deleteCategory(c),
            icon: const Icon(Icons.delete_outline_rounded, size: 19, color: AppColors.danger),
          ),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          _chip(
            '${c['alias'] ?? ''}'.isEmpty ? '—' : '${c['alias']}',
            const Color(0xFF064E3B),
            const Color(0xFFD1FAE5),
            mono: true,
          ),
          const SizedBox(width: 8),
          InkWell(
            onTap: uploading ? null : () => _uploadCategoryImage(c),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.image_outlined, size: 14, color: AppColors.blue600),
                const SizedBox(width: 4),
                Text(
                  img == null ? 'Upload PNG' : 'Change PNG',
                  style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.blue600),
                ),
              ]),
            ),
          ),
          const Spacer(),
          _chip(
            active ? 'Active' : 'Inactive',
            active ? const Color(0xFF065F46) : const Color(0xFF475569),
            active ? const Color(0xFFECFDF5) : const Color(0xFFF1F5F9),
          ),
          SizedBox(
            height: 28,
            child: Transform.scale(
              scale: 0.78,
              child: Switch.adaptive(value: active, activeTrackColor: AppColors.emerald, onChanged: (v) => _setCatStatus(c, v)),
            ),
          ),
        ]),

        // ── Expandable Subcategories Child Container ──
        if (isExpanded) ...[
          const SizedBox(height: 10),
          Container(
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFD1FAE5)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: const BoxDecoration(
                    color: Color(0xFFECFDF5),
                    borderRadius: BorderRadius.vertical(top: Radius.circular(11)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.account_tree_outlined, size: 15, color: Color(0xFF065F46)),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Subcategories of ${c['name']}',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF065F46)),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      InkWell(
                        onTap: () => _editEntity(parentCategory: c),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: AppColors.emerald,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: const Text(
                            '+ Add Sub',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.white),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                if (subs.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(14),
                    child: Text(
                      'No subcategories yet. Tap "+ Add Sub" to create one.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                  )
                else
                  for (var idx = 0; idx < subs.length; idx++) _subcategoryTile(c, subs[idx], idx + 1, idx == subs.length - 1),
              ],
            ),
          ),
        ],
      ]),
    );
  }

  Widget _subcategoryTile(Map<String, dynamic> parentCat, Map<String, dynamic> s, int sno, bool isLast) {
    final subId = _id(s);
    final subImg = _imageUrl(s);
    final subActive = s['status'] != 'inactive';
    final subUploading = _uploadingSub == subId;

    return Container(
      padding: const EdgeInsets.fromLTRB(10, 9, 8, 9),
      decoration: BoxDecoration(
        border: isLast ? null : const Border(bottom: BorderSide(color: Color(0xFFE2E8F0))),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 20,
            child: Text('$sno', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AppColors.slate400)),
          ),
          InkWell(
            borderRadius: BorderRadius.circular(9),
            onTap: subUploading ? null : () => _uploadSubcategoryImage(s),
            child: Container(
              width: 40,
              height: 40,
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(9),
                border: Border.all(color: subImg == null ? const Color(0xFFCBD5E1) : AppColors.border),
              ),
              child: subUploading
                  ? const Center(child: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)))
                  : subImg == null
                      ? Center(child: Text(_icon(s), style: const TextStyle(fontSize: 16)))
                      : Image.network(subImg, fit: BoxFit.cover, errorBuilder: (_, __, ___) => Center(child: Text(_icon(s)))),
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                '${s['name']}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
              ),
              const SizedBox(height: 3),
              Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if ('${s['alias'] ?? ''}'.isNotEmpty)
                  _chip('${s['alias']}', const Color(0xFF064E3B), const Color(0xFFD1FAE5), mono: true),
                _chip('${_count(s)} Products', const Color(0xFF1D4ED8), const Color(0xFFEFF6FF)),
                InkWell(
                  onTap: () => _setSubStatus(s, !subActive),
                  child: _chip(
                    subActive ? '● Active' : '○ Inactive',
                    subActive ? const Color(0xFF065F46) : const Color(0xFF64748B),
                    subActive ? const Color(0xFFECFDF5) : const Color(0xFFE2E8F0),
                  ),
                ),
              ]),
            ]),
          ),
          IconButton(
            tooltip: 'Edit subcategory',
            visualDensity: VisualDensity.compact,
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
            onPressed: () => _editEntity(entity: s, parentCategory: parentCat),
            icon: const Icon(Icons.edit_outlined, size: 17, color: AppColors.blue600),
          ),
          IconButton(
            tooltip: 'Delete subcategory',
            visualDensity: VisualDensity.compact,
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
            onPressed: () => _deleteSubcategory(s),
            icon: const Icon(Icons.delete_outline_rounded, size: 17, color: AppColors.danger),
          ),
        ],
      ),
    );
  }

  Widget _chip(String text, Color fg, Color bg, {bool mono = false}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(7)),
        child: Text(
          text,
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w800,
            color: fg,
            fontFamily: mono ? 'monospace' : null,
          ),
        ),
      );
}

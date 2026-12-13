import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../models/catalog_item.dart';
import '../../../theme/app_theme.dart';

class InventorySpreadsheetTable extends StatelessWidget {
  final List<CatalogItem> items;
  final ValueChanged<int> onSelectIndex;
  final ValueChanged<CatalogItem>? onViewItem;
  final ValueChanged<CatalogItem>? onEditItem;
  final ValueChanged<CatalogItem>? onChangeShowIn;

  const InventorySpreadsheetTable({
    super.key,
    required this.items,
    required this.onSelectIndex,
    this.onViewItem,
    this.onEditItem,
    this.onChangeShowIn,
  });

  static final NumberFormat _money = NumberFormat('#,##0.00');

  static String _showLabel(String v) => switch (v) {
        'marketplace' => 'MKT',
        'pos' => 'POS',
        'hidden' => 'HIDE',
        _ => 'BOTH',
      };

  static Widget _compactTags(List<String> tags, Color fg, Color bg, Color border) {
    if (tags.isEmpty) {
      return const Text('—', style: TextStyle(fontSize: 11.5, color: Color(0xFF94A3B8)));
    }
    final shown = tags.take(2).toList();
    final extra = tags.length - shown.length;
    return Wrap(
      spacing: 4,
      runSpacing: 3,
      children: [
        for (final t in shown)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(5),
              border: Border.all(color: border, width: 0.7),
            ),
            child: Text(t, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: fg)),
          ),
        if (extra > 0)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
              borderRadius: BorderRadius.circular(5),
            ),
            child: Text('+$extra', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.vertical,
      padding: const EdgeInsets.only(bottom: 84),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: SizedBox(
          width: 1470,
          child: Column(
            children: [
              // Order matching web Inventory: Actions, Show, SKU, Stock, Box, Rack, Company, Model, Purchase, MRG, Selling, ->, Live, Margin, Value, Product, Cat, Subcat
              Container(
                color: const Color(0xFFEFF6F4),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                child: const Row(
                  children: [
                    SizedBox(width: 72, child: _HeaderCell('ACTIONS')),
                    SizedBox(width: 64, child: _HeaderCell('SHOW')),
                    SizedBox(width: 88, child: _HeaderCell('SKU')),
                    SizedBox(width: 62, child: Center(child: _HeaderCell('STOCK'))),
                    SizedBox(width: 58, child: _HeaderCell('BOX')),
                    SizedBox(width: 58, child: _HeaderCell('RACK')),
                    SizedBox(width: 118, child: _HeaderCell('COMPANY')),
                    SizedBox(width: 118, child: _HeaderCell('MODEL')),
                    SizedBox(width: 86, child: Align(alignment: Alignment.centerRight, child: _HeaderCell('PURCHASE'))),
                    SizedBox(width: 80, child: Align(alignment: Alignment.centerRight, child: _HeaderCell('MRG'))),
                    SizedBox(width: 86, child: Align(alignment: Alignment.centerRight, child: _HeaderCell('SELLING'))),
                    SizedBox(width: 34, child: Center(child: _HeaderCell('→'))),
                    SizedBox(width: 82, child: Align(alignment: Alignment.centerRight, child: _HeaderCell('LIVE'))),
                    SizedBox(width: 64, child: Center(child: _HeaderCell('MARGIN'))),
                    SizedBox(width: 92, child: Align(alignment: Alignment.centerRight, child: _HeaderCell('VALUE'))),
                    SizedBox(width: 170, child: Padding(padding: EdgeInsets.only(left: 8), child: _HeaderCell('PRODUCT'))),
                    SizedBox(width: 74, child: _HeaderCell('CAT')),
                    SizedBox(width: 74, child: _HeaderCell('SUBCAT')),
                  ],
                ),
              ),
              const Divider(height: 1, color: AppColors.border),
              ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: items.length,
                separatorBuilder: (_, __) => const Divider(height: 1, color: Color(0xFFF1F5F9)),
                itemBuilder: (ctx, i) {
                  final it = items[i];
                  final mrg = it.marginAmount;
                  final mrgPct = it.marginPercent;
                  final liveVal = it.livePrice ?? it.slPrice;
                  final lowStock = it.qty <= 0;
                  return Container(
                    color: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    child: Row(
                      children: [
                        // ACTIONS (View & Edit only; Delete is inside Product Detail page)
                        SizedBox(
                          width: 72,
                          child: Row(
                            children: [
                              InkWell(
                                borderRadius: BorderRadius.circular(6),
                                onTap: () => onViewItem != null ? onViewItem!(it) : onSelectIndex(i),
                                child: Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFECFDF5),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: const Color(0xFFA7F3D0)),
                                  ),
                                  child: const Icon(Icons.visibility_outlined, size: 15, color: Color(0xFF006837)),
                                ),
                              ),
                              const SizedBox(width: 6),
                              InkWell(
                                borderRadius: BorderRadius.circular(6),
                                onTap: () => onEditItem != null ? onEditItem!(it) : onSelectIndex(i),
                                child: Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFECFDF5),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: const Color(0xFFA7F3D0)),
                                  ),
                                  child: const Icon(Icons.edit_outlined, size: 15, color: Color(0xFF047857)),
                                ),
                              ),
                            ],
                          ),
                        ),
                        // SHOW
                        SizedBox(
                          width: 64,
                          child: InkWell(
                            onTap: onChangeShowIn != null ? () => onChangeShowIn!(it) : null,
                            borderRadius: BorderRadius.circular(6),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF8FAFC),
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(color: const Color(0xFFCBD5E1)),
                              ),
                              child: Center(
                                child: Text(
                                  _showLabel(it.visibility),
                                  style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Color(0xFF334155)),
                                ),
                              ),
                            ),
                          ),
                        ),
                        // SKU
                        SizedBox(
                          width: 88,
                          child: Text(
                            it.code,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppColors.forest),
                          ),
                        ),
                        // STOCK
                        SizedBox(
                          width: 62,
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: lowStock ? const Color(0xFFFEF2F2) : const Color(0xFFF8FAFC),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: lowStock ? const Color(0xFFFECACA) : const Color(0xFFCBD5E1)),
                              ),
                              child: Text(
                                '${it.qty}',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: lowStock ? AppColors.danger : AppColors.textPrimary,
                                ),
                              ),
                            ),
                          ),
                        ),
                        // BOX
                        SizedBox(
                          width: 58,
                          child: Text(
                            it.boxNumber.isNotEmpty ? it.boxNumber : '—',
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                          ),
                        ),
                        // RACK
                        SizedBox(
                          width: 58,
                          child: Text(
                            it.rackNumber.isNotEmpty ? it.rackNumber : '—',
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                          ),
                        ),
                        // COMPANY (compact tags)
                        SizedBox(
                          width: 118,
                          child: Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: _compactTags(
                              it.companies,
                              const Color(0xFF334155),
                              const Color(0xFFF8FAFC),
                              const Color(0xFFCBD5E1),
                            ),
                          ),
                        ),
                        // MODEL (compact tags)
                        SizedBox(
                          width: 118,
                          child: Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: _compactTags(
                              it.models,
                              const Color(0xFF047857),
                              const Color(0xFFECFDF5),
                              const Color(0xFFA7F3D0),
                            ),
                          ),
                        ),
                        // PURCHASE
                        SizedBox(
                          width: 86,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Text(
                              '₹${_money.format(it.price)}',
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF475569)),
                            ),
                          ),
                        ),
                        // MRG (₹ Margin amount)
                        SizedBox(
                          width: 80,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Text(
                              '₹${_money.format(mrg)}',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: mrg >= 0 ? const Color(0xFF047857) : AppColors.danger,
                              ),
                            ),
                          ),
                        ),
                        // SELLING
                        SizedBox(
                          width: 86,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Text(
                              '₹${_money.format(it.slPrice)}',
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                            ),
                          ),
                        ),
                        // ARROW ->
                        const SizedBox(
                          width: 34,
                          child: Center(
                            child: Icon(Icons.arrow_forward_rounded, size: 15, color: Color(0xFF047857)),
                          ),
                        ),
                        // LIVE PRICE
                        SizedBox(
                          width: 82,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Text(
                              '₹${_money.format(liveVal)}',
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF059669)),
                            ),
                          ),
                        ),
                        // MARGIN %
                        SizedBox(
                          width: 64,
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                '${mrgPct.toStringAsFixed(1)}%',
                                style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Color(0xFFB45309)),
                              ),
                            ),
                          ),
                        ),
                        // STOCK VALUE
                        SizedBox(
                          width: 92,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Text(
                              '₹${_money.format(it.stockValue)}',
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF065F46)),
                            ),
                          ),
                        ),
                        // PRODUCT
                        SizedBox(
                          width: 170,
                          child: Padding(
                            padding: const EdgeInsets.only(left: 8, right: 6),
                            child: Text(
                              it.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                            ),
                          ),
                        ),
                        // CAT
                        SizedBox(
                          width: 74,
                          child: Text(
                            it.category.isNotEmpty ? it.category : '—',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF047857)),
                          ),
                        ),
                        // SUBCAT
                        SizedBox(
                          width: 74,
                          child: Text(
                            it.subcategory.isNotEmpty ? it.subcategory : '—',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HeaderCell extends StatelessWidget {
  final String text;
  const _HeaderCell(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(
        color: Color(0xFF475569),
        fontWeight: FontWeight.w800,
        fontSize: 10.5,
        letterSpacing: 0.4,
      ),
    );
  }
}

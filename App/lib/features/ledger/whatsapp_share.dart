import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../models/app_settings.dart';
import '../../providers/auth_provider.dart';
import '../../providers/customer_provider.dart';
import '../../providers/settings_provider.dart';
import '../../services/supabase_service.dart';

/// WhatsApp payment reminder and payment receipt: a picture card with the shop
/// logo, shop name, website, amount and UPI ID, sent with a short caption.
/// On Android it opens the customer's WhatsApp chat directly; elsewhere (or
/// without WhatsApp) the normal share sheet opens.

const _website = 'nsyu.in';
const _websiteUrl = 'https://nsyu.in/';
const _channel = MethodChannel('nsyu/whatsapp');

const _green = Color(0xFF0F6B3A);
const _mint = Color(0xFFEAF6EF);
const _panel = Color(0xFFD3ECDD);
const _ink = Color(0xFF1F2D27);
const _red = Color(0xFFDC2626);
const _paidGreen = Color(0xFF15803D);

final _money2 = NumberFormat.currency(locale: 'en_IN', symbol: '₹ ', decimalDigits: 2);
final _money0 = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
final _day = DateFormat('dd MMM yyyy');

String _short(double v) => v == v.roundToDouble() ? _money0.format(v) : NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2).format(v);

class _Shop {
  final String name;
  final String upiId;
  final ui.Image? logo;
  const _Shop(this.name, this.upiId, this.logo);
}

/// Shop name, UPI ID and logo, read fresh so a newly saved UPI ID shows at once.
Future<_Shop> _loadShop(BuildContext context) async {
  final auth = context.read<AuthProvider>();
  final provider = context.read<SettingsProvider>();
  AppSettings s = provider.settings;
  try {
    s = await SupabaseService().fetchSettings().timeout(const Duration(seconds: 8));
  } catch (_) {}
  final name = auth.shopName.isNotEmpty ? auth.shopName : s.company;
  ui.Image? logo;
  // Logo from the shop record, else the one set in Business profile.
  final url = s.logo.trim().isNotEmpty ? s.logo.trim() : auth.shopLogo.trim();
  try {
    Uint8List? bytes;
    if (url.startsWith('http')) {
      final res = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) bytes = res.bodyBytes;
    } else if (url.startsWith('assets/')) {
      bytes = (await rootBundle.load(url)).buffer.asUint8List();
    }
    if (bytes != null) {
      final codec = await ui.instantiateImageCodec(bytes, targetWidth: 240);
      logo = (await codec.getNextFrame()).image;
    }
  } catch (_) {}
  return _Shop(name, s.upiId.trim(), logo);
}

/// Indian mobile numbers get the 91 country code; other numbers are kept as typed.
String _waPhone(String? raw) {
  var d = (raw ?? '').replaceAll(RegExp(r'[^0-9]'), '');
  if (d.length == 11 && d.startsWith('0')) d = d.substring(1);
  if (d.length == 10) d = '91$d';
  return d.length >= 11 ? d : '';
}

/// Payment reminder for a customer balance. Amount is red while money is due.
/// When [customerId] is given and money is due, the reminder is recorded so the
/// daily reminder list knows when this customer was last reminded.
/// Returns true when WhatsApp (or the share sheet) was opened.
Future<bool> shareBalanceOnWhatsApp(BuildContext context,
    {required String customerName, String? phone, required double balance, String? customerId}) async {
  final customers = context.read<CustomerProvider>();
  final opened = await _run(context, (shop) {
    final due = balance > 0.005;
    final text = due
        ? 'Dear $customerName, your pending balance at ${shop.name} is ${_short(balance)}. '
            'Please pay at the earliest.${shop.upiId.isNotEmpty ? '\nUPI ID: ${shop.upiId}' : ''}\n\n${shop.name} · $_websiteUrl'
        : 'Dear $customerName, ${balance < -0.005 ? 'you have an advance of ${_short(-balance)}' : 'your account'} at ${shop.name}'
            '${balance < -0.005 ? '.' : ' is fully settled. Thank you!'}\n\n${shop.name} · $_websiteUrl';
    final card = _ShareCard(
      shop: shop,
      title: due ? 'PAYMENT REMINDER' : 'BALANCE UPDATE',
      customerName: customerName,
      label: due ? 'OUTSTANDING BALANCE' : (balance < -0.005 ? 'ADVANCE BALANCE' : 'ALL SETTLED'),
      amount: balance.abs(),
      amountColor: due ? _red : _paidGreen,
      lines: [
        ('Date', _day.format(DateTime.now())),
        if (due) ('Due Date', 'Immediate'),
      ],
      showUpi: due,
    );
    return (card, text, _waPhone(phone));
  });
  if (opened && balance > 0.005 && customerId != null && customerId.isNotEmpty) {
    await customers.markReminded(customerId);
  }
  return opened;
}

/// Receipt for a payment received from the customer.
Future<void> shareReceiptOnWhatsApp(BuildContext context,
    {required String customerName,
    String? phone,
    required double amount,
    required DateTime date,
    String? receiptNo,
    required double balanceAfter}) async {
  await _run(context, (shop) {
    final due = balanceAfter > 0.005;
    final text = 'Dear $customerName, we received ${_short(amount)} on ${_day.format(date)}'
        '${receiptNo != null && receiptNo.isNotEmpty ? ' (Receipt $receiptNo)' : ''}. '
        '${due ? 'Balance due: ${_short(balanceAfter)}.' : 'Thank you!'}'
        '${due && shop.upiId.isNotEmpty ? '\nUPI ID: ${shop.upiId}' : ''}\n\n${shop.name} · $_websiteUrl';
    final card = _ShareCard(
      shop: shop,
      title: 'PAYMENT RECEIVED',
      customerName: customerName,
      label: 'AMOUNT RECEIVED',
      amount: amount,
      amountColor: _paidGreen,
      lines: [
        if (receiptNo != null && receiptNo.isNotEmpty) ('Receipt No', receiptNo),
        ('Date', _day.format(date)),
        ('Balance due', due ? _short(balanceAfter) : 'Nil'),
      ],
      redValue: due ? 'Balance due' : null,
      showUpi: due,
    );
    return (card, text, _waPhone(phone));
  });
}

bool _busy = false;

Future<bool> _run(BuildContext context, (Widget, String, String) Function(_Shop shop) build) async {
  if (_busy) return false;
  _busy = true;
  final messenger = ScaffoldMessenger.maybeOf(context);
  messenger?.showSnackBar(const SnackBar(content: Text('Preparing WhatsApp message…'), duration: Duration(seconds: 2)));
  try {
    final shop = await _loadShop(context);
    if (!context.mounted) return false;
    final (card, text, phone) = build(shop);
    final png = await _capture(context, card);
    final dir = Directory('${(await getTemporaryDirectory()).path}/share_cards');
    await dir.create(recursive: true);
    final file = File('${dir.path}/nsyu_${DateTime.now().millisecondsSinceEpoch}.png');
    await file.writeAsBytes(png);
    var sent = false;
    if (Platform.isAndroid) {
      try {
        sent = await _channel.invokeMethod<bool>('sendImage', {'path': file.path, 'text': text, 'phone': phone}) ?? false;
      } catch (_) {}
    }
    if (!sent) {
      final r = await Share.shareXFiles([XFile(file.path, mimeType: 'image/png')], text: text);
      sent = r.status == ShareResultStatus.success;
    }
    return sent;
  } catch (e) {
    messenger?.showSnackBar(SnackBar(content: Text('Could not open WhatsApp: $e')));
    return false;
  } finally {
    _busy = false;
  }
}

/// Paints [card] off screen and returns it as a PNG.
Future<Uint8List> _capture(BuildContext context, Widget card) async {
  final key = GlobalKey();
  final entry = OverlayEntry(
    builder: (_) => Positioned(
      left: -5000,
      top: 0,
      width: 360,
      child: RepaintBoundary(key: key, child: Material(type: MaterialType.transparency, child: card)),
    ),
  );
  Overlay.of(context, rootOverlay: true).insert(entry);
  try {
    await WidgetsBinding.instance.endOfFrame;
    var boundary = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
    if (boundary.debugNeedsPaint) {
      await WidgetsBinding.instance.endOfFrame;
      boundary = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
    }
    final image = await boundary.toImage(pixelRatio: 3);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    return data!.buffer.asUint8List();
  } finally {
    entry.remove();
  }
}

class _ShareCard extends StatelessWidget {
  final _Shop shop;
  final String title;
  final String customerName;
  final String label;
  final double amount;
  final Color amountColor;
  final List<(String, String)> lines;
  final String? redValue;
  final bool showUpi;

  const _ShareCard({
    required this.shop,
    required this.title,
    required this.customerName,
    required this.label,
    required this.amount,
    required this.amountColor,
    required this.lines,
    this.redValue,
    required this.showUpi,
  });

  @override
  Widget build(BuildContext context) {
    final initials = shop.name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).take(2).map((w) => w[0].toUpperCase()).join();
    return Container(
      color: _mint,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          // Header: logo, shop name, website, title
          Container(
            color: _green,
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                      clipBehavior: Clip.antiAlias,
                      alignment: Alignment.center,
                      child: shop.logo != null
                          ? RawImage(image: shop.logo, width: 52, height: 52, fit: BoxFit.cover)
                          : Text(initials.isEmpty ? 'S' : initials,
                              style: const TextStyle(color: _green, fontSize: 20, fontWeight: FontWeight.w900)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(shop.name,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800, height: 1.15)),
                          const SizedBox(height: 2),
                          const Text(_website, style: TextStyle(color: Color(0xFFBFE3CD), fontSize: 13, fontWeight: FontWeight.w600)),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Text(title,
                    style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w900, letterSpacing: 0.5)),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 6),
            child: Text('Dear $customerName,',
                maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: _ink, fontSize: 15, fontWeight: FontWeight.w700)),
          ),
          // Amount panel
          Container(
            margin: const EdgeInsets.fromLTRB(20, 6, 20, 0),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            decoration: BoxDecoration(color: _panel, borderRadius: BorderRadius.circular(12)),
            child: Column(
              children: [
                Text(label, style: const TextStyle(color: _ink, fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 0.4)),
                const SizedBox(height: 6),
                Text(_money2.format(amount),
                    style: TextStyle(color: amountColor, fontSize: 34, fontWeight: FontWeight.w900)),
                const SizedBox(height: 8),
                for (final (k, v) in lines)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text.rich(
                      TextSpan(children: [
                        TextSpan(text: '$k: ', style: const TextStyle(fontWeight: FontWeight.w800)),
                        TextSpan(text: v, style: TextStyle(color: k == redValue ? _red : _ink, fontWeight: k == redValue ? FontWeight.w800 : FontWeight.w500)),
                      ]),
                      style: const TextStyle(color: _ink, fontSize: 13.5),
                    ),
                  ),
              ],
            ),
          ),
          // UPI ID (left blank when the shop has not entered one)
          if (showUpi)
            Container(
              margin: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: BoxDecoration(color: _panel, borderRadius: BorderRadius.circular(12)),
              child: Text('UPI ID: ${shop.upiId}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: _ink, fontSize: 18, fontWeight: FontWeight.w800)),
            ),
          const SizedBox(height: 18),
          Container(
            color: _green,
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: const Column(
              children: [
                Text('Thank you for your business', style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                SizedBox(height: 2),
                Text(_website, style: TextStyle(color: Color(0xFFBFE3CD), fontSize: 12)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Small round WhatsApp button used under balances and on payment entries.
class WhatsAppShareButton extends StatelessWidget {
  final VoidCallback onTap;
  final String tooltip;

  /// Red when a payment reminder is due; WhatsApp green otherwise.
  final bool reminderDue;
  const WhatsAppShareButton({super.key, required this.onTap, this.tooltip = 'Send on WhatsApp', this.reminderDue = false});

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: reminderDue ? const Color(0xFFDC2626) : const Color(0xFF25D366),
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: const Padding(
            padding: EdgeInsets.all(6),
            child: SizedBox(width: 18, height: 18, child: CustomPaint(painter: _WhatsAppGlyph())),
          ),
        ),
      ),
    );
  }
}

/// WhatsApp-style mark: a round chat bubble with a tail and a phone handset.
class _WhatsAppGlyph extends CustomPainter {
  const _WhatsAppGlyph();

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final stroke = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.09
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final c = Offset(w * 0.53, w * 0.47);
    final r = w * 0.40;
    // Bubble: circle open at the lower left, closed with a short tail.
    canvas.drawArc(Rect.fromCircle(center: c, radius: r), 2.25, 5.4, false, stroke);
    const start = 2.25, sweep = 5.4; // gap at the lower left for the tail
    final tail = Path()
      ..moveTo(c.dx + r * math.cos(start), c.dy + r * math.sin(start))
      ..lineTo(w * 0.04, w * 0.97)
      ..lineTo(c.dx + r * math.cos(start + sweep), c.dy + r * math.sin(start + sweep));
    canvas.drawPath(tail, stroke);
    // Handset
    const icon = Icons.phone;
    final tp = TextPainter(
      text: TextSpan(
        text: String.fromCharCode(icon.codePoint),
        style: TextStyle(fontSize: w * 0.46, fontFamily: icon.fontFamily, package: icon.fontPackage, color: Colors.white),
      ),
      textDirection: ui.TextDirection.ltr,
    )..layout();
    tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

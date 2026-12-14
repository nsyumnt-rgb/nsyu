import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../providers/customer_portal_provider.dart';
import '../../services/customer_portal_service.dart';
import '../../theme/app_theme.dart';
import 'portal_addresses_screen.dart';
import 'portal_bills_screen.dart';
import 'portal_ledger_screen.dart';
import 'portal_message_preferences_screen.dart';
import 'portal_notifications_screen.dart';
import 'portal_shop_picker_screen.dart';
import 'portal_tickets_screen.dart';

class PortalMoreScreen extends StatefulWidget {
  const PortalMoreScreen({super.key});

  @override
  State<PortalMoreScreen> createState() => _PortalMoreScreenState();
}

class _PortalMoreScreenState extends State<PortalMoreScreen> {
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _gstinCtrl = TextEditingController();
  final _whatsappCtrl = TextEditingController();
  bool _saving = false;
  bool _filled = false;

  @override
  void initState() {
    super.initState();
    _fillFrom(context.read<CustomerPortalProvider>().customer);
  }

  /// Fills the form once, from the customer's saved profile (never from sample data).
  void _fillFrom(Map<String, dynamic>? cust) {
    if (_filled || cust == null || cust.isEmpty) return;
    _filled = true;
    _nameCtrl.text = cust['name']?.toString() ?? '';
    _emailCtrl.text = cust['email']?.toString() ?? '';
    _addressCtrl.text = cust['address']?.toString() ?? '';
    _gstinCtrl.text = cust['gstin']?.toString() ?? '';
    _whatsappCtrl.text = cust['whatsappNumber']?.toString() ?? '';
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _addressCtrl.dispose();
    _gstinCtrl.dispose();
    _whatsappCtrl.dispose();
    super.dispose();
  }

  Future<void> _handleSave() async {
    final name = _nameCtrl.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    final email = _emailCtrl.text.trim();
    final gstin = _gstinCtrl.text.replaceAll(RegExp(r'\s+'), '').toUpperCase();
    if (name.length < 2) {
      showAppSnackBar(context, 'Please enter your name', isError: true);
      return;
    }
    if (email.isNotEmpty && !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)) {
      showAppSnackBar(context, 'Please enter a valid email address', isError: true);
      return;
    }
    if (gstin.isNotEmpty && !RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$').hasMatch(gstin)) {
      showAppSnackBar(context, 'GSTIN must be 15 characters, like 22AAAAA0000A1Z5', isError: true);
      return;
    }

    setState(() => _saving = true);
    try {
      // Empty values are sent on purpose: they clear an optional field.
      await context.read<CustomerPortalProvider>().updateProfile(
        name: name,
        email: email,
        address: _addressCtrl.text.trim(),
        gstin: gstin,
        whatsappNumber: _whatsappCtrl.text.trim(),
      );
      _gstinCtrl.text = gstin;
      if (mounted) {
        showAppSnackBar(context, 'Profile updated');
      }
    } catch (e) {
      if (mounted) {
        showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _profileField(
    TextEditingController ctrl,
    String label,
    String hint,
    IconData icon, {
    TextInputType? keyboard,
    int maxLines = 1,
    int? maxLength,
    String? helper,
    bool upper = false,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: ctrl,
        keyboardType: keyboard,
        maxLines: maxLines,
        maxLength: maxLength,
        textCapitalization: upper ? TextCapitalization.characters : TextCapitalization.words,
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          helperText: helper,
          counterText: '',
          prefixIcon: Icon(icon, size: 18, color: AppColors.textSecondary),
          filled: true,
          fillColor: AppColors.bg,
          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10),
            borderSide: const BorderSide(color: AppColors.border),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10),
            borderSide: const BorderSide(color: AppColors.border),
          ),
          isDense: true,
        ),
      ),
    );
  }

  void _showChangePasswordDialog() {
    final portal = context.read<CustomerPortalProvider>();
    final cust = portal.customer;
    final identifier = cust?['email']?.toString() ?? cust?['phone']?.toString() ?? '';

    final otpCtrl = TextEditingController();
    final newPassCtrl = TextEditingController();
    final confirmPassCtrl = TextEditingController();

    bool otpSent = false;
    bool dialogLoading = false;
    String? dialogError;
    String? dialogMessage;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Text(
            otpSent ? 'Reset Customer Password' : 'Change Password',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17, color: AppColors.navy900),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (dialogError != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.dangerBg,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      dialogError!,
                      style: const TextStyle(color: AppColors.danger, fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                if (dialogMessage != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.successBg,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      dialogMessage!,
                      style: const TextStyle(color: AppColors.success, fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                if (!otpSent) ...[
                  Text(
                    'We will send a verification code to your registered identifier ($identifier) to verify your identity.',
                    style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.4),
                  ),
                ] else ...[
                  TextField(
                    controller: otpCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, letterSpacing: 6),
                    decoration: InputDecoration(
                      labelText: 'Verification Code (OTP)',
                      hintText: 'Enter code',
                      counterText: '',
                      filled: true,
                      fillColor: AppColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: newPassCtrl,
                    obscureText: true,
                    decoration: InputDecoration(
                      labelText: 'New Password (Min 6 chars)',
                      prefixIcon: const Icon(Icons.lock_outline, size: 18),
                      filled: true,
                      fillColor: AppColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: confirmPassCtrl,
                    obscureText: true,
                    decoration: InputDecoration(
                      labelText: 'Confirm New Password',
                      prefixIcon: const Icon(Icons.lock_reset, size: 18),
                      filled: true,
                      fillColor: AppColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      isDense: true,
                    ),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel', style: TextStyle(color: AppColors.textSecondary)),
            ),
            if (!otpSent)
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.navy900,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: dialogLoading
                    ? null
                    : () async {
                        setDialogState(() {
                          dialogLoading = true;
                          dialogError = null;
                        });
                        try {
                          final res = await CustomerPortalService().forgotPassword(identifier: identifier);
                          setDialogState(() {
                            dialogLoading = false;
                            otpSent = true;
                            dialogMessage = res['message']?.toString() ?? 'Verification code sent!';
                          });
                        } catch (err) {
                          setDialogState(() {
                            dialogLoading = false;
                            dialogError = err.toString().replaceAll('Exception: ', '');
                          });
                        }
                      },
                child: dialogLoading
                    ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Send Verification Code'),
              )
            else
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.navy900,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: dialogLoading
                    ? null
                    : () async {
                        final otp = otpCtrl.text.trim();
                        final pass = newPassCtrl.text.trim();
                        final confirm = confirmPassCtrl.text.trim();

                        if (otp.length < 4 || otp.length > 8) {
                          setDialogState(() => dialogError = 'Enter valid verification code');
                          return;
                        }
                        if (pass.length < 6) {
                          setDialogState(() => dialogError = 'Password must be at least 6 characters');
                          return;
                        }
                        if (pass != confirm) {
                          setDialogState(() => dialogError = 'Passwords do not match');
                          return;
                        }

                        setDialogState(() {
                          dialogLoading = true;
                          dialogError = null;
                        });

                        try {
                          await CustomerPortalService().resetPassword(
                            identifier: identifier,
                            otp: otp,
                            newPassword: pass,
                          );
                          if (!ctx.mounted) return;
                          Navigator.pop(ctx);
                          if (!mounted) return;
                          showAppSnackBar(context, 'Password updated successfully!');
                        } catch (err) {
                          setDialogState(() {
                            dialogLoading = false;
                            dialogError = err.toString().replaceAll('Exception: ', '');
                          });
                        }
                      },
                child: dialogLoading
                    ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Update Password'),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _handleLogout() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.bold)),
        content: const Text(
          'Are you sure you want to sign out of your customer account?',
          style: TextStyle(color: AppColors.textSecondary, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: AppColors.textSecondary)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.danger,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );

    if (confirm == true && mounted) {
      await context.read<AuthProvider>().logout();
      await CustomerPortalService().clearSession();
      if (mounted) {
        Navigator.of(context).popUntil((route) => route.isFirst);
      }
    }
  }

  Future<void> _handleDeleteAccount() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Delete Account?', style: TextStyle(fontWeight: FontWeight.bold, color: AppColors.danger)),
        content: const Text(
          'Your login access, saved addresses, cart, and wishlist will be permanently removed. Past invoices and shop ledger records are preserved per statutory retention policy.',
          style: TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep Account')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete My Account'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    try {
      await CustomerPortalService().deleteAccount(reason: 'Customer self-service deletion');
      if (!mounted) return;
      await context.read<AuthProvider>().logout();
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
    } catch (e) {
      if (mounted) showAppSnackBar(context, e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  void _showPolicyDialog(String title, String? bodyText, String fallbackText) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
        content: SingleChildScrollView(
          child: Text(
            (bodyText != null && bodyText.trim().isNotEmpty) ? bodyText : fallbackText,
            style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.45),
          ),
        ),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final portal = context.watch<CustomerPortalProvider>();
    final auth = context.watch<AuthProvider>();
    final cust = portal.customer;
    final dbMetrics = portal.dashboardData;

    _fillFrom(cust);

    final shop = (cust?['shop'] as Map<String, dynamic>?) ?? (dbMetrics?['shop'] as Map<String, dynamic>?) ?? {};
    final shopName = cust?['shopName']?.toString() ?? dbMetrics?['shopName']?.toString() ?? shop['name']?.toString() ?? 'NSYU';
    final customerName = cust?['name']?.toString() ??
        dbMetrics?['customerName']?.toString() ??
        (auth.userName.isNotEmpty && auth.userName != 'NSYU' ? auth.userName : 'Customer');
    final mobileNumber = cust?['phone']?.toString() ??
        dbMetrics?['mobileNumber']?.toString() ??
        (auth.isCustomer && auth.registeredMobile?.isNotEmpty == true ? auth.registeredMobile! : '—');
    final balance = parseDouble(cust?['currentBalance'] ??
        cust?['current_balance'] ??
        dbMetrics?['outstandingBalance'] ??
        portal.currentBalance);
    final openingBal = parseDouble(cust?['opening_balance'] ?? cust?['openingBalance']);
    final initials = customerName.isNotEmpty ? customerName.substring(0, 1).toUpperCase() : 'C';

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        flexibleSpace: Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF04261D), Color(0xFF064E3B), Color(0xFF047857)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
          ),
        ),
        elevation: 0,
        title: const Text(
          'Profile & Settings',
          style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── 1. Hero Customer Header Card ──
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Container(
                    width: 54,
                    height: 54,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF04261D), Color(0xFF064E3B), Color(0xFF047857)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Center(
                      child: Text(
                        initials,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          customerName,
                          style: const TextStyle(
                            fontSize: 16.5,
                            fontWeight: FontWeight.bold,
                            color: AppColors.navy900,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          shopName,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                        const SizedBox(height: 6),
                        const StatusChip(
                          label: 'VERIFIED CUSTOMER',
                          variant: StatusChipVariant.info,
                          fontSize: 10,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 16),

            // ── 2. Account Information (Read-Only) ──
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'ACCOUNT OVERVIEW',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.bold,
                      color: AppColors.textSecondary,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 14),
                  _buildInfoRow(
                    icon: Icons.phone_outlined,
                    label: 'Registered Mobile',
                    child: Text(
                      '+91 $mobileNumber',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.navy900),
                    ),
                  ),
                  const Divider(height: 18, color: AppColors.border),
                  _buildInfoRow(
                    icon: Icons.account_balance_wallet_outlined,
                    label: 'Current Balance',
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        AmountText(
                          amount: balance.abs(),
                          fontSize: 13.5,
                          fontWeight: FontWeight.bold,
                          color: balance > 0
                              ? AppColors.danger
                              : (balance < 0 ? AppColors.warning : AppColors.success),
                        ),
                        const SizedBox(width: 6),
                        StatusChip(
                          label: balance > 0 ? 'Due' : (balance < 0 ? 'Advance' : 'Cleared'),
                          variant: balance > 0
                              ? StatusChipVariant.danger
                              : (balance < 0 ? StatusChipVariant.warning : StatusChipVariant.success),
                          fontSize: 10,
                        ),
                      ],
                    ),
                  ),
                  const Divider(height: 18, color: AppColors.border),
                  _buildInfoRow(
                    icon: Icons.history_outlined,
                    label: 'Opening Balance',
                    child: AmountText(
                      amount: openingBal.abs(),
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 16),

            // ── 3. Editable Contact Details ──
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'YOUR DETAILS',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.bold,
                      color: AppColors.textSecondary,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 14),
                  _profileField(_nameCtrl, 'Full name / Business name', 'e.g. Sharma Electronics', Icons.person_outline,
                      maxLength: 100, helper: 'Shown on your bills from this shop'),
                  _profileField(_whatsappCtrl, 'WhatsApp number (optional)', 'Leave empty to use $mobileNumber',
                      Icons.chat_outlined,
                      keyboard: TextInputType.phone,
                      maxLength: 20,
                      helper: 'Only if your WhatsApp is on a different number'),
                  _profileField(_gstinCtrl, 'GSTIN (optional)', '22AAAAA0000A1Z5', Icons.receipt_long_outlined,
                      maxLength: 15, upper: true, helper: '15 characters, printed on GST bills'),
                  TextField(
                    controller: _emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(
                      labelText: 'Email Address',
                      hintText: 'e.g. name@example.com',
                      prefixIcon: const Icon(Icons.email_outlined, size: 18, color: AppColors.textSecondary),
                      filled: true,
                      fillColor: AppColors.bg,
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _addressCtrl,
                    maxLines: 2,
                    decoration: InputDecoration(
                      labelText: 'Delivery / Shipping Address',
                      hintText: 'Enter your full shop/home address',
                      prefixIcon: const Icon(Icons.location_on_outlined, size: 18, color: AppColors.textSecondary),
                      filled: true,
                      fillColor: AppColors.bg,
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 16),
                  PrimaryButton(
                    label: _saving ? 'Saving Changes...' : 'Save Profile Changes',
                    icon: Icons.check_circle_outline,
                    onPressed: _saving ? null : _handleSave,
                  ),
                ],
              ),
            ),

            const SizedBox(height: 16),

            // ── 4. Password & Security Card ──
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'SECURITY',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.bold,
                      color: AppColors.textSecondary,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 10),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.blue50,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(Icons.location_on_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Saved Addresses', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: Text('${portal.addresses.length} saved address(es)', style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalAddressesScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.receipt_long_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('My Orders & Track', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: const Text('View order history & delivery progress', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => portal.switchTab(2),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.account_balance_wallet_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('My Ledger (Khata)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: const Text('View debit/credit balance statement', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalLedgerScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.description_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('My Bills & Invoices', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: const Text('Download GST bills & payment receipts', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalBillsScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.favorite_outline_rounded, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Wishlist', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: Text('${portal.wishlist.length} saved product(s)', style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => portal.switchTab(3),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.notifications_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Notifications', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: Text('${portal.unreadNotifications} unread alert(s)', style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalNotificationsScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.storefront_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Switch Shop', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: Text('Active: $shopName', style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalShopPickerScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.headset_mic_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Help & Support', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    subtitle: const Text('Contact shop support or view tickets', style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalTicketsScreen())),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.privacy_tip_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Privacy Policy', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => _showPolicyDialog(
                      'Privacy Policy',
                      portal.policies?['privacyPolicy']?.toString(),
                      'Your profile, addresses, orders, and ledger records are strictly isolated per shop on NSYU and never shared across unrelated tenants.',
                    ),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: AppColors.blue50, borderRadius: BorderRadius.circular(10)),
                      child: const Icon(Icons.gavel_outlined, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text('Terms & Conditions', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900)),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => _showPolicyDialog(
                      'Terms & Conditions',
                      portal.policies?['termsConditions']?.toString(),
                      'Orders are fulfilled subject to product availability and shop policy. Returns or cancellations are handled per the active shop terms.',
                    ),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.blue50,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(Icons.forum_rounded, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text(
                      'Message Preferences',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900),
                    ),
                    subtitle: const Text(
                      'Choose WhatsApp, email, both or neither',
                      style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const PortalMessagePreferencesScreen()),
                    ),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.blue50,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(Icons.lock_reset_rounded, color: AppColors.navy900, size: 20),
                    ),
                    title: const Text(
                      'Change Password',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.navy900),
                    ),
                    subtitle: const Text(
                      'Update your customer login password securely',
                      style: TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    onTap: _showChangePasswordDialog,
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // ── 5. Sign Out & Delete Account Buttons ──
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.danger,
                  side: const BorderSide(color: Color(0xFFFECACA)),
                  backgroundColor: AppColors.dangerBg,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                ),
                icon: const Icon(Icons.logout_rounded, size: 18),
                label: const Text(
                  'Sign Out of Customer Account',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                ),
                onPressed: _handleLogout,
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: TextButton.icon(
                style: TextButton.styleFrom(foregroundColor: AppColors.danger),
                icon: const Icon(Icons.delete_forever_outlined, size: 18),
                label: const Text(
                  'Delete Customer Account',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                ),
                onPressed: _handleDeleteAccount,
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow({
    required IconData icon,
    required String label,
    required Widget child,
  }) {
    return Row(
      children: [
        Icon(icon, size: 18, color: AppColors.textSecondary),
        const SizedBox(width: 10),
        Text(
          label,
          style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
        ),
        const Spacer(),
        child,
      ],
    );
  }
}

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../providers/auth_provider.dart';
import '../../../providers/customer_portal_provider.dart';
import '../../../services/supabase_service.dart';
import '../../../services/customer_portal_service.dart';
import '../../../theme/app_theme.dart';
import '../widgets/login_header_widget.dart';
import '../widgets/server_settings_dialog.dart';
import '../widgets/customer_otp_dialog.dart';
import '../widgets/create_account_sheet.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();

  bool _isCustomerMode = false;
  bool _obscurePassword = true;
  bool _rememberMe = true;
  bool _loading = false;
  String? _error;
  bool _checkingConnection = false;
  bool? _isConnected;
  String _connectionDetails = '';

  @override
  void initState() {
    super.initState();
    _checkBackendHealth();
  }

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _checkBackendHealth() async {
    if (!mounted) return;
    setState(() {
      _checkingConnection = true;
    });

    try {
      final health = await SupabaseService().checkHealth();
      if (!mounted) return;
      setState(() {
        _checkingConnection = false;
        _isConnected = health['success'] == true;
        if (_isConnected == true) {
          _connectionDetails = 'Supabase PostgreSQL Connected';
        } else {
          _connectionDetails = health['message']?.toString() ?? 'Unreachable';
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _checkingConnection = false;
        _isConnected = false;
        _connectionDetails = 'Offline';
      });
    }
  }

  void _showServerSettings() {
    ServerSettingsDialog.show(
      context,
      onSaved: _checkBackendHealth,
    );
  }

  Future<void> _handleLogin() async {
    final identifier = _identifierCtrl.text.trim();
    final password = _passwordCtrl.text.trim();

    if (identifier.isEmpty) {
      setState(() {
        _error = _isCustomerMode ? 'Please enter your email or mobile number.' : 'Please enter your email or username.';
      });
      return;
    }

    if (password.isEmpty) {
      setState(() {
        _error = 'Please enter your password.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final auth = context.read<AuthProvider>();

      if (_isCustomerMode) {
        // Customer Portal Login: Try password login first
        bool success = await auth.loginAsCustomerWithPassword(
          identifier: identifier,
          password: password,
        );

        // Fallback: If password login failed and entered password is 4 to 8 digits, attempt OTP verification
        if (!success && RegExp(r'^\d{4,8}$').hasMatch(password)) {
          success = await auth.loginAsCustomer(
            identifier: identifier,
            otp: password,
          );
        }

        if (success && mounted) {
          context.read<CustomerPortalProvider>().init();
        }

        if (!mounted) return;
        setState(() {
          _loading = false;
          if (!success) {
            _error = auth.lastError ?? 'Invalid customer credentials. Please check your email/mobile and password.';
          }
        });
      } else {
        // Staff / Owner Login
        bool success = await auth.login(identifier, password);

        // Smart fallback: If Staff/Owner login failed, check if this is a Customer account
        if (!success) {
          final custSuccess = await auth.loginAsCustomerWithPassword(
            identifier: identifier,
            password: password,
          );
          if (custSuccess) {
            if (mounted) {
              context.read<CustomerPortalProvider>().init();
            }
            if (!mounted) return;
            setState(() {
              _isCustomerMode = true;
              _loading = false;
            });
            return;
          }
        }

        if (!mounted) return;
        setState(() {
          _loading = false;
          if (!success) {
            _error = auth.lastError ?? 'Invalid credentials. Please verify your email/password.';
          }
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  void _showCreateAccount() {
    CreateAccountSheetHelper.show(
      context,
      isCustomerMode: _isCustomerMode,
      onAccountCreated: (identifier, {String? password, bool isOwner = false}) {
        setState(() {
          _identifierCtrl.text = identifier;
          if (password != null && password.isNotEmpty) {
            _passwordCtrl.text = password;
          }
          if (isOwner) {
            _isCustomerMode = false;
          }
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(isOwner
                ? 'Business registered successfully! Tap Login to continue.'
                : 'Account created! Tap Login to access your portal.'),
            backgroundColor: const Color(0xFF047857),
          ),
        );
      },
    );
  }

  Future<void> _handleCustomerOtpLogin() async {
    final identifier = _identifierCtrl.text.trim();
    if (identifier.isEmpty) {
      setState(() {
        _error = 'Please enter your registered email or mobile number first.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await CustomerPortalService().requestOtp(identifier: identifier);
      if (!mounted) return;
      setState(() => _loading = false);

      final maskedEmail = res['maskedEmail']?.toString();
      final code = res['verificationCode']?.toString() ?? res['otp']?.toString();
      final msg = res['message']?.toString();

      await CustomerOtpDialog.show(
        context,
        identifier: identifier,
        maskedEmail: maskedEmail,
        initialOtp: code,
        message: msg,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  void _showCustomerForgotPasswordDialog() {
    final idCtrl = TextEditingController(text: _identifierCtrl.text.trim());
    final otpCtrl = TextEditingController();
    final newPassCtrl = TextEditingController();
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
            otpSent ? 'Reset Customer Password' : 'Forgot Password',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (dialogError != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      dialogError!,
                      style: const TextStyle(color: Colors.red, fontSize: 12),
                    ),
                  ),
                if (dialogMessage != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      dialogMessage!,
                      style: const TextStyle(color: Colors.green, fontSize: 12),
                    ),
                  ),
                if (!otpSent) ...[
                  const Text(
                    'Enter your registered email address or mobile number. We will send a 4-digit verification code.',
                    style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: idCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Email or Mobile',
                      prefixIcon: Icon(Icons.person_outline),
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ] else ...[
                  TextField(
                    controller: otpCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, letterSpacing: 6),
                    decoration: const InputDecoration(
                      labelText: 'Verification Code (OTP)',
                      border: OutlineInputBorder(),
                      counterText: '',
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: newPassCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'New Password (Min 6 chars)',
                      prefixIcon: Icon(Icons.lock_outline),
                      border: OutlineInputBorder(),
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
              style: TextButton.styleFrom(foregroundColor: const Color(0xFF64748B)),
              child: const Text('Cancel'),
            ),
            if (!otpSent)
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF047857),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: dialogLoading
                    ? null
                    : () async {
                        final val = idCtrl.text.trim();
                        if (val.isEmpty) {
                          setDialogState(() => dialogError = 'Please enter email or mobile');
                          return;
                        }
                        setDialogState(() {
                          dialogLoading = true;
                          dialogError = null;
                        });
                        try {
                          final res = await CustomerPortalService().forgotPassword(identifier: val);
                          final code = res['verificationCode']?.toString() ?? res['otp']?.toString();
                          setDialogState(() {
                            dialogLoading = false;
                            otpSent = true;
                            dialogMessage = res['message']?.toString() ?? 'Code sent to registered email';
                            if (code != null && code.isNotEmpty) {
                              otpCtrl.text = code;
                            }
                          });
                        } catch (err) {
                          setDialogState(() {
                            dialogLoading = false;
                            dialogError = err.toString().replaceAll('Exception: ', '');
                          });
                        }
                      },
                child: dialogLoading
                    ? const SizedBox(
                        height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Send Code'),
              )
            else
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF047857),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: dialogLoading
                    ? null
                    : () async {
                        final otp = otpCtrl.text.trim();
                        final pass = newPassCtrl.text.trim();
                        if (otp.length < 4 || otp.length > 8) {
                          setDialogState(() => dialogError = 'Enter valid verification code');
                          return;
                        }
                        if (pass.length < 6) {
                          setDialogState(() => dialogError = 'Password must be at least 6 characters');
                          return;
                        }
                        setDialogState(() {
                          dialogLoading = true;
                          dialogError = null;
                        });
                        try {
                          await CustomerPortalService().resetPassword(
                            identifier: idCtrl.text.trim(),
                            otp: otp,
                            newPassword: pass,
                          );
                          if (!ctx.mounted) return;
                          Navigator.pop(ctx);
                          if (!mounted) return;
                          setState(() {
                            _passwordCtrl.text = pass;
                            _identifierCtrl.text = idCtrl.text.trim();
                          });
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Password reset successfully! Please log in.'),
                              backgroundColor: Color(0xFF047857),
                            ),
                          );
                        } catch (err) {
                          setDialogState(() {
                            dialogLoading = false;
                            dialogError = err.toString().replaceAll('Exception: ', '');
                          });
                        }
                      },
                child: dialogLoading
                    ? const SizedBox(
                        height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Reset Password'),
              ),
          ],
        ),
      ),
    );
  }

  InputDecoration _fieldDecoration(
      {required String label, required String hint, required IconData icon, Widget? suffix}) {
    OutlineInputBorder border(Color c, double w) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c, width: w));
    return InputDecoration(
      filled: true,
      fillColor: AppColors.surface,
      labelText: label,
      labelStyle: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
      hintText: hint,
      hintStyle: const TextStyle(fontSize: 13, color: AppColors.slate400),
      prefixIcon: Icon(icon, size: 20, color: AppColors.textSecondary),
      suffixIcon: suffix,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: border(AppColors.border, 1.2),
      enabledBorder: border(AppColors.border, 1.2),
      focusedBorder: border(AppColors.brand600, 1.6),
    );
  }

  @override
  Widget build(BuildContext context) {
    const fieldText = TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.textPrimary);
    const linkStyle = TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.brand600);

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Logo + name. Long-press opens server settings.
                  GestureDetector(
                    onLongPress: _showServerSettings,
                    child: LoginHeaderWidget(subtitle: _isCustomerMode ? 'Customer sign in' : 'Shop sign in'),
                  ),
                  if (_isConnected == false && !_checkingConnection)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        _connectionDetails.isNotEmpty
                            ? 'Offline ($_connectionDetails). Long-press the logo for server settings.'
                            : 'Offline. Long-press the logo for server settings.',
                        style: const TextStyle(fontSize: 11.5, color: AppColors.warning),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  const SizedBox(height: 24),

                  // Staff / Owner vs Customer
                  Container(
                    decoration: BoxDecoration(
                      color: AppColors.slate100,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    padding: const EdgeInsets.all(4),
                    child: Row(
                      children: [
                        Expanded(
                          child: _buildSegmentedTab(
                            label: 'Staff / Owner',
                            icon: Icons.storefront_outlined,
                            isActive: !_isCustomerMode,
                            onTap: () => setState(() {
                              _isCustomerMode = false;
                              _error = null;
                            }),
                          ),
                        ),
                        Expanded(
                          child: _buildSegmentedTab(
                            label: 'Customer',
                            icon: Icons.person_outline_rounded,
                            isActive: _isCustomerMode,
                            onTap: () => setState(() {
                              _isCustomerMode = true;
                              _error = null;
                            }),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  TextField(
                    controller: _identifierCtrl,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    style: fieldText,
                    decoration: _fieldDecoration(
                      label: _isCustomerMode ? 'Mobile number or email' : 'Email or username',
                      hint: _isCustomerMode ? 'Enter mobile or email' : 'Enter email or username',
                      icon: Icons.person_outline_rounded,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _passwordCtrl,
                    obscureText: _obscurePassword,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) {
                      if (!_loading) _handleLogin();
                    },
                    style: fieldText,
                    decoration: _fieldDecoration(
                      label: 'Password',
                      hint: 'Enter your password',
                      icon: Icons.lock_outline_rounded,
                      suffix: IconButton(
                        tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                        icon: Icon(
                          _obscurePassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                          size: 19,
                          color: AppColors.textSecondary,
                        ),
                        onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                      ),
                    ),
                  ),
                  const SizedBox(height: 6),

                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      InkWell(
                        onTap: () => setState(() => _rememberMe = !_rememberMe),
                        borderRadius: BorderRadius.circular(6),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
                          child: Row(
                            children: [
                              SizedBox(
                                width: 18,
                                height: 18,
                                child: Checkbox(
                                  value: _rememberMe,
                                  onChanged: (v) => setState(() => _rememberMe = v ?? true),
                                  activeColor: AppColors.brand600,
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
                                ),
                              ),
                              const SizedBox(width: 8),
                              const Text('Remember me', style: TextStyle(fontSize: 13, color: AppColors.ink700)),
                            ],
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          if (_isCustomerMode) {
                            _showCustomerForgotPasswordDialog();
                          } else {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Please contact your administrator or store owner to reset password.'),
                                backgroundColor: AppColors.brand700,
                              ),
                            );
                          }
                        },
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                          minimumSize: const Size(48, 40),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: const Text('Forgot password?', style: linkStyle),
                      ),
                    ],
                  ),

                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF2F2),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFFECACA)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.error_outline, size: 16, color: Color(0xFFDC2626)),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(_error!, style: const TextStyle(fontSize: 12.5, color: Color(0xFFDC2626))),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),

                  SizedBox(
                    height: 50,
                    child: FilledButton(
                      onPressed: _loading ? null : _handleLogin,
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.brand600,
                        disabledBackgroundColor: AppColors.brand600.withValues(alpha: 0.6),
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: _loading
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white),
                            )
                          : const Text('Sign in', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700)),
                    ),
                  ),

                  if (_isCustomerMode) ...[
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 48,
                      child: OutlinedButton(
                        onPressed: _loading ? null : _handleCustomerOtpLogin,
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppColors.forest,
                          side: const BorderSide(color: AppColors.border, width: 1.2),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text(
                          'Sign in with OTP code',
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                  ],

                  const SizedBox(height: 22),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Text('New here?', style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                      TextButton(
                        onPressed: _showCreateAccount,
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          minimumSize: const Size(48, 40),
                        ),
                        child: const Text('Create account', style: linkStyle),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSegmentedTab({
    required String label,
    required IconData icon,
    required bool isActive,
    required VoidCallback onTap,
  }) {
    return Semantics(
      selected: isActive,
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(9),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          decoration: BoxDecoration(
            color: isActive ? AppColors.surface : Colors.transparent,
            borderRadius: BorderRadius.circular(9),
            boxShadow: isActive
                ? [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 4, offset: const Offset(0, 1))]
                : null,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: isActive ? AppColors.forest : AppColors.textSecondary),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  style: TextStyle(
                    fontWeight: isActive ? FontWeight.w700 : FontWeight.w600,
                    fontSize: 13,
                    color: isActive ? AppColors.forest : AppColors.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

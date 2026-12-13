import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config/supabase_config.dart';
import '../models/business_profile.dart';
import '../services/supabase_service.dart';
import '../services/customer_portal_service.dart';

class AuthProvider extends ChangeNotifier {
  static const _mobileKey = 'nsyu_owner_mobile';
  static const _loggedInKey = 'nsyu_logged_in';
  static const _isCustomerKey = 'nsyu_is_customer';
  static const _isSuperAdminKey = 'nsyu_is_super_admin';
  static const _userNameKey = 'nsyu_user_name';
  static const _userEmailKey = 'nsyu_user_email';
  static const _roleNameKey = 'nsyu_role_name';
  static const _accountTypeKey = 'nsyu_account_type';
  static const _shopNameKey = 'nsyu_shop_name';
  static const _shopCodeKey = 'nsyu_shop_code';
  static const _shopAddressKey = 'nsyu_shop_address';
  static const _shopPhoneKey = 'nsyu_shop_phone';
  static const _shopEmailKey = 'nsyu_shop_email';
  static const _shopLogoKey = 'nsyu_shop_logo';

  String? _registeredMobile;
  bool _isLoggedIn = false;
  bool _isCustomer = false;
  bool _isSuperAdmin = false;
  bool loaded = false;
  Map<String, dynamic>? _sellerApproval;

  String _userName = '';
  String _userEmail = '';
  String _roleName = 'Owner';
  String _accountType = 'owner';
  int _shopId = 1;
  String _shopName = '';
  String _shopCode = '';
  String _shopAddress = '';
  String _shopPhone = '';
  String _shopEmail = '';
  String _shopLogo = '';
  Map<String, bool> _fieldPermissions = {};

  /// Per-section view rights from /auth/me (`permissions[module].can_view`),
  /// already false for sections the platform admin switched off. Same data the
  /// website uses to show or hide its sidebar items.
  Map<String, bool> _moduleView = {};
  List<String> _lockedModules = [];
  String _platformAnnouncement = '';
  bool _loadingProfile = false;
  String? _lastError;
  List<Map<String, dynamic>> _shops = [];
  bool _loadingShops = false;

  /// Shops a staff account is assigned to (from /auth/me). Empty for owners.
  List<int> _assignedShopIds = [];

  /// True when a staff account is signed in but its token carries no shop —
  /// it is assigned to several shops (or was removed from the saved one) and
  /// must pick one before using the app.
  bool _needsShopPick = false;

  String? get registeredMobile => _registeredMobile;
  bool get isLoggedIn => _isLoggedIn;
  bool get isCustomer => _isCustomer;
  bool get isSuperAdmin => _isSuperAdmin;
  Map<String, dynamic>? get sellerApproval => _sellerApproval;
  bool get hasAccount => _registeredMobile != null && _registeredMobile!.isNotEmpty;
  String get userName => _userName;
  String get userEmail => _userEmail;
  String get roleName => _roleName;
  String get accountType => _accountType;
  int get shopId => _shopId;
  String get shopName => _shopName;
  String get shopCode => _shopCode;
  String get shopAddress => _shopAddress;
  String get shopPhone => _shopPhone;
  String get shopEmail => _shopEmail;
  String get shopLogo => _shopLogo;
  String? get lastError => _lastError;
  bool get isOwner =>
      _isSuperAdmin || _accountType == 'owner' || _roleName.toLowerCase() == 'owner';
  /// Whether this user may open a section (dashboard, billing, products, …).
  /// Unknown sections stay visible so older servers keep working.
  bool canView(String module) => _moduleView[module] ?? true;
  List<String> get lockedModules => List.unmodifiable(_lockedModules);
  String get platformAnnouncement => _platformAnnouncement;

  bool get canViewPurchasePrice => isOwner || (_fieldPermissions['purchase_price'] ?? false);
  bool get loadingProfile => _loadingProfile;
  List<Map<String, dynamic>> get shops => _shops;
  bool get loadingShops => _loadingShops;
  bool get isStaff => _accountType == 'employee';
  List<int> get assignedShopIds => List.unmodifiable(_assignedShopIds);
  bool get hasMultipleShops => isStaff && _assignedShopIds.length > 1;
  bool get needsShopPick => _isLoggedIn && !_isCustomer && !_isSuperAdmin && _needsShopPick;

  BusinessProfile get currentProfile => BusinessProfile(
        businessName: _shopName.isNotEmpty ? _shopName : 'NSYU Traders',
        shopCode: _shopCode,
        ownerName: _userName.isNotEmpty ? _userName : 'Owner',
        role: _roleName.isNotEmpty ? _roleName : (isOwner ? 'Owner' : 'Staff'),
        phone: _registeredMobile ?? _shopPhone,
        email: _userEmail.isNotEmpty ? _userEmail : _shopEmail,
        address: _shopAddress,
        profileImage: _shopLogo,
        isOwner: isOwner,
      );

  /// The password is simply the last 5 digits of the registered mobile number.
  String get expectedPassword {
    final m = _registeredMobile ?? '';
    return m.length <= 5 ? m : m.substring(m.length - 5);
  }

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    _registeredMobile = prefs.getString(_mobileKey);

    _isLoggedIn = prefs.getBool(_loggedInKey) ?? false;
    _isCustomer = prefs.getBool(_isCustomerKey) ?? false;
    _isSuperAdmin = prefs.getBool(_isSuperAdminKey) ?? false;
    _shopId = SupabaseConfig.shopId;
    _userName = prefs.getString(_userNameKey) ?? '';
    _userEmail = prefs.getString(_userEmailKey) ?? '';
    _roleName = prefs.getString(_roleNameKey) ?? 'Owner';
    _accountType = prefs.getString(_accountTypeKey) ?? 'owner';
    _shopName = prefs.getString(_shopNameKey) ?? '';
    _shopCode = prefs.getString(_shopCodeKey) ?? '';
    _shopAddress = prefs.getString(_shopAddressKey) ?? '';
    _shopPhone = prefs.getString(_shopPhoneKey) ?? '';
    _shopEmail = prefs.getString(_shopEmailKey) ?? '';
    _shopLogo = prefs.getString(_shopLogoKey) ?? '';

    loaded = true;
    notifyListeners();

    if (_isLoggedIn && !_isCustomer) {
      refreshProfile();
    }
  }

  /// Pulls fresh authenticated user profile and shop details from Supabase PostgreSQL
  Future<void> refreshProfile() async {
    if (_loadingProfile) return;
    _loadingProfile = true;

    try {
      final me = await SupabaseService().fetchCurrentUserProfile();
      if (me != null) {
        _accountType = me['accountType']?.toString() ?? 'owner';
        _roleName = me['roleName']?.toString() ?? (isOwner ? 'Owner' : 'Staff');
        _isSuperAdmin = me['isSuperAdmin'] == true ||
            _accountType == 'super_admin' ||
            _roleName.toLowerCase() == 'super_admin';
        _assignedShopIds = me['assignedShopIds'] is List
            ? (me['assignedShopIds'] as List)
                .map((e) => int.tryParse(e.toString()))
                .whereType<int>()
                .toList()
            : <int>[];

        _fieldPermissions = me['fieldPermissions'] is Map
            ? (me['fieldPermissions'] as Map).map((k, v) => MapEntry(k.toString(), v == true))
            : <String, bool>{};

        _moduleView = me['permissions'] is Map
            ? (me['permissions'] as Map).map(
                (k, v) => MapEntry(k.toString(), v is Map ? v['can_view'] == true : v == true),
              )
            : <String, bool>{};
        _lockedModules = me['lockedModules'] is List
            ? (me['lockedModules'] as List).map((e) => e.toString()).toList()
            : <String>[];
        _platformAnnouncement = me['platformAnnouncement']?.toString() ?? '';

        final actor = me['owner'] ?? me['employee'];
        int? actorOwnerId;
        if (actor is Map) {
          actorOwnerId = int.tryParse('${actor['id'] ?? ''}');
          if (actor['name'] != null) _userName = actor['name'].toString();
          if (actor['email'] != null) _userEmail = actor['email'].toString();
          if (actor['phone'] != null && actor['phone'].toString().isNotEmpty) {
            _registeredMobile = actor['phone'].toString();
          }
        }

        final prefs = await SharedPreferences.getInstance();
        await prefs.setBool(_isSuperAdminKey, _isSuperAdmin);

        if (_isSuperAdmin) {
          _needsShopPick = false;
          _sellerApproval = null;
          _shopId = 0;
          await SupabaseConfig.updateConfig(ownerId: actorOwnerId ?? 0, shopId: 0);
          await prefs.setString(_userNameKey, _userName);
          await prefs.setString(_userEmailKey, _userEmail);
          await prefs.setString(_roleNameKey, _roleName);
          await prefs.setString(_accountTypeKey, _accountType);
          _loadingProfile = false;
          notifyListeners();
          return;
        }

        _sellerApproval = me['sellerApproval'] is Map
            ? Map<String, dynamic>.from(me['sellerApproval'] as Map)
            : null;

        final meShopId = me['shopId'] is int ? me['shopId'] as int : int.tryParse('${me['shopId']}');
        if (isStaff && meShopId == null) {
          // Staff token without a shop: never guess (the saved/default id may
          // belong to a shop they can't access) — ask them to choose.
          _needsShopPick = true;
          _loadingProfile = false;
          notifyListeners();
          return;
        }
        _needsShopPick = false;
        if (meShopId != null) {
          _shopId = meShopId;
          await SupabaseConfig.updateConfig(shopId: _shopId, ownerId: actorOwnerId);
          // Fetch current shop details
          final shop = await SupabaseService().fetchShopDetails(_shopId);
          if (shop != null) {
            _shopName = shop['name']?.toString() ?? _shopName;
            _shopCode = shop['code']?.toString() ?? _shopCode;
            _shopAddress = shop['address']?.toString() ?? _shopAddress;
            _shopPhone = shop['phone']?.toString() ?? _shopPhone;
            _shopEmail = shop['email']?.toString() ?? _shopEmail;
            _shopLogo = shop['logo']?.toString() ?? _shopLogo;
          }
        } else {
          if (actorOwnerId != null) {
            await SupabaseConfig.updateConfig(ownerId: actorOwnerId);
          }
        }

        // Persist to SharedPreferences for fast subsequent offline startups
        await prefs.setString(_userNameKey, _userName);
        await prefs.setString(_userEmailKey, _userEmail);
        await prefs.setString(_roleNameKey, _roleName);
        await prefs.setString(_accountTypeKey, _accountType);
        await prefs.setString(_shopNameKey, _shopName);
        await prefs.setString(_shopCodeKey, _shopCode);
        await prefs.setString(_shopAddressKey, _shopAddress);
        await prefs.setString(_shopPhoneKey, _shopPhone);
        await prefs.setString(_shopEmailKey, _shopEmail);
        await prefs.setString(_shopLogoKey, _shopLogo);
        if (_registeredMobile != null) {
          await prefs.setString(_mobileKey, _registeredMobile!);
        }
      }
    } catch (_) {}

    _loadingProfile = false;
    notifyListeners();
  }

  /// Updates business / shop information in database and refreshes local state
  Future<String?> updateBusinessInfo({
    required String name,
    required String code,
    required String phone,
    String email = '',
    String address = '',
    String logo = '',
  }) async {
    if (!isOwner) {
      return 'Permission denied: Only business Owner can modify business information.';
    }

    try {
      final updated = await SupabaseService().updateShopDetails(_shopId, {
        'name': name.trim(),
        'code': code.trim().toUpperCase(),
        'phone': phone.trim(),
        'email': email.trim(),
        'address': address.trim(),
        'logo': logo.trim(),
      });

      _shopName = updated['name']?.toString() ?? name;
      _shopCode = updated['code']?.toString() ?? code;
      _shopPhone = updated['phone']?.toString() ?? phone;
      _shopEmail = updated['email']?.toString() ?? email;
      _shopAddress = updated['address']?.toString() ?? address;
      _shopLogo = updated['logo']?.toString() ?? logo;

      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_shopNameKey, _shopName);
      await prefs.setString(_shopCodeKey, _shopCode);
      await prefs.setString(_shopPhoneKey, _shopPhone);
      await prefs.setString(_shopEmailKey, _shopEmail);
      await prefs.setString(_shopAddressKey, _shopAddress);
      await prefs.setString(_shopLogoKey, _shopLogo);

      notifyListeners();
      return null;
    } catch (e) {
      return e.toString().replaceAll('Exception: ', '');
    }
  }

  /// Loads all shops associated with this business/owner
  Future<void> loadShops() async {
    if (!_isLoggedIn || _isCustomer) return;
    _loadingShops = true;
    notifyListeners();
    try {
      _shops = await SupabaseService().fetchShops();
    } catch (e) {
      debugPrint('[loadShops] Error: $e');
    }
    _loadingShops = false;
    notifyListeners();
  }

  /// Registers a brand new shop / branch under this Owner account
  Future<String?> registerNewShop({
    required String name,
    String? code,
    String? address,
    String? phone,
    String? email,
    String? logo,
  }) async {
    if (!isOwner) {
      return 'Only the business Owner can register a new shop or branch.';
    }
    try {
      await SupabaseService().registerShop(
        name: name,
        code: code,
        address: address,
        phone: phone,
        email: email,
        logo: logo,
      );
      await loadShops();
      return null; // success
    } catch (e) {
      return e.toString().replaceAll('Exception: ', '');
    }
  }

  /// Switches active shop context and updates local credentials and token
  Future<String?> switchActiveShop(int targetShopId) async {
    try {
      final res = await SupabaseService().switchShop(targetShopId);
      final shop = res['shop'] as Map<String, dynamic>?;
      if (shop != null) {
        _shopId = targetShopId;
        _shopName = shop['name']?.toString() ?? _shopName;
        _shopCode = shop['code']?.toString() ?? _shopCode;
        _shopAddress = shop['address']?.toString() ?? _shopAddress;
        _shopPhone = shop['phone']?.toString() ?? _shopPhone;
        _shopEmail = shop['email']?.toString() ?? _shopEmail;
        _shopLogo = shop['logo']?.toString() ?? _shopLogo;

        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(_shopNameKey, _shopName);
        await prefs.setString(_shopCodeKey, _shopCode);
        await prefs.setString(_shopAddressKey, _shopAddress);
        await prefs.setString(_shopPhoneKey, _shopPhone);
        await prefs.setString(_shopEmailKey, _shopEmail);
        await prefs.setString(_shopLogoKey, _shopLogo);
      }
      _needsShopPick = false;
      // Role and field permissions are per shop for staff — reload them for
      // the new shop before the app shows anything.
      await refreshProfile();
      await loadShops();
      notifyListeners();
      return null;
    } catch (e) {
      return e.toString().replaceAll('Exception: ', '');
    }
  }

  /// Toggles shop active/inactive status
  Future<String?> toggleShopActiveStatus(int targetShopId) async {
    if (!isOwner) {
      return 'Only the business Owner can change shop active status.';
    }
    try {
      await SupabaseService().toggleShopStatus(targetShopId);
      await loadShops();
      return null;
    } catch (e) {
      return e.toString().replaceAll('Exception: ', '');
    }
  }

  /// First-time setup: register the business mobile number and log in.
  Future<String> register(String mobile) async {
    final prefs = await SharedPreferences.getInstance();
    _registeredMobile = mobile.trim();
    _isLoggedIn = true;
    await prefs.setString(_mobileKey, _registeredMobile!);
    await prefs.setBool(_loggedInKey, true);
    await SupabaseService().ensureAuth(force: true, mobile: _registeredMobile!);
    await refreshProfile();
    notifyListeners();
    return expectedPassword;
  }

  /// Full-fledged Business Owner self-registration
  Future<bool> registerBusiness({
    required String name,
    required String email,
    required String password,
    String? phone,
    String? shopName,
    String? shopCode,
    String? address,
  }) async {
    _lastError = null;
    try {
      final res = await SupabaseService().registerOwner(
        name: name,
        email: email,
        password: password,
        phone: phone,
        shopName: shopName,
        shopCode: shopCode,
        address: address,
      );

      final token = res['data']?['accessToken'];
      if (token != null) {
        final prefs = await SharedPreferences.getInstance();
        _isLoggedIn = true;
        _isCustomer = false;
        _userEmail = email.trim();
        _userName = name.trim();
        if (phone != null && phone.trim().isNotEmpty) {
          _registeredMobile = phone.trim();
          await prefs.setString(_mobileKey, _registeredMobile!);
        }
        await prefs.setString(_userEmailKey, _userEmail);
        await prefs.setString(_userNameKey, _userName);
        await prefs.setBool(_loggedInKey, true);
        await prefs.setBool(_isCustomerKey, false);
        await refreshProfile();
        notifyListeners();
        return true;
      }
      return false;
    } catch (e) {
      _lastError = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  /// Returns true and logs in if mobile/email + password match database.
  Future<bool> login(String input, String password) async {
    final trimmed = input.trim();
    final trimmedPass = password.trim();
    _lastError = null;

    try {
      // Authenticate with the Supabase / backend API
      final token = await SupabaseService().ensureAuth(
        force: true,
        mobile: trimmed,
        password: trimmedPass,
      );

      if (token != null) {
        final prefs = await SharedPreferences.getInstance();
        _isLoggedIn = true;
        _isCustomer = false;
        _isSuperAdmin = false;
        _sellerApproval = null;
        _userEmail = trimmed;
        await prefs.setString(_userEmailKey, _userEmail);
        await prefs.setBool(_loggedInKey, true);
        await prefs.setBool(_isCustomerKey, false);
        await prefs.setBool(_isSuperAdminKey, false);
        await refreshProfile();
        notifyListeners();
        return true;
      }
      _lastError = SupabaseService().lastAuthError ?? 'Invalid email/username or password.';
      notifyListeners();
      return false;
    } catch (e) {
      _lastError = e.toString().replaceAll('Exception: ', '');
      return false;
    }
  }

  /// Customer Portal Email / Mobile + Password Login
  Future<bool> loginAsCustomerWithPassword({
    required String identifier,
    required String password,
    String? shopCode,
  }) async {
    _lastError = null;
    try {
      final effectiveId = identifier.trim();
      final res = await CustomerPortalService().loginWithPassword(
        identifier: effectiveId,
        password: password.trim(),
        shopCode: shopCode,
      );
      final customer = res['customer'] as Map<String, dynamic>?;

      _isLoggedIn = true;
      _isCustomer = true;
      _userName = customer?['name']?.toString() ?? 'Customer';
      _registeredMobile = customer?['phone']?.toString() ?? effectiveId;
      _userEmail = customer?['email']?.toString() ?? '';

      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_loggedInKey, true);
      await prefs.setBool(_isCustomerKey, true);
      await prefs.setString(_userNameKey, _userName);
      await prefs.setString(_mobileKey, _registeredMobile!);
      if (_userEmail.isNotEmpty) {
        await prefs.setString(_userEmailKey, _userEmail);
      }

      notifyListeners();
      return true;
    } catch (e) {
      _lastError = e.toString().replaceAll('Exception: ', '');
      return false;
    }
  }

  /// Customer Portal Email / Mobile + 4-Digit OTP Login
  Future<bool> loginAsCustomer({
    String? identifier,
    String? phone,
    required String otp,
    String? shopCode,
  }) async {
    _lastError = null;
    try {
      final effectiveId = (identifier ?? phone ?? '').trim();
      final res = await CustomerPortalService().verifyOtp(
        identifier: effectiveId,
        otp: otp,
        shopCode: shopCode,
      );
      final customer = res['customer'] as Map<String, dynamic>?;

      _isLoggedIn = true;
      _isCustomer = true;
      _userName = customer?['name']?.toString() ?? 'Customer';
      _registeredMobile = customer?['phone']?.toString() ?? effectiveId;

      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_loggedInKey, true);
      await prefs.setBool(_isCustomerKey, true);
      await prefs.setString(_userNameKey, _userName);
      await prefs.setString(_mobileKey, _registeredMobile!);

      notifyListeners();
      return true;
    } catch (e) {
      _lastError = e.toString().replaceAll('Exception: ', '');
      return false;
    }
  }

  Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    _isLoggedIn = false;
    _isCustomer = false;
    _isSuperAdmin = false;
    _sellerApproval = null;
    await prefs.setBool(_loggedInKey, false);
    await prefs.remove(_isCustomerKey);
    await prefs.remove(_isSuperAdminKey);
    await prefs.remove(_roleNameKey);
    await prefs.remove(_accountTypeKey);
    await prefs.remove(_userNameKey);
    await prefs.remove(_userEmailKey);
    await prefs.remove(_shopNameKey);
    await prefs.remove(_shopCodeKey);
    await prefs.remove(_shopAddressKey);
    await prefs.remove(_shopPhoneKey);
    await prefs.remove(_shopEmailKey);
    await prefs.remove(_shopLogoKey);
    await SupabaseConfig.clearAuth();
    await CustomerPortalService().logout();
    _fieldPermissions.clear();
    _assignedShopIds = [];
    _needsShopPick = false;
    _shops = [];
    _moduleView = {};
    _lockedModules = [];
    _platformAnnouncement = '';
    _accountType = 'owner';
    _roleName = 'Owner';
    _shopId = 1;
    _userName = '';
    _userEmail = '';
    _shopName = '';
    _shopCode = '';
    _shopAddress = '';
    _shopPhone = '';
    _shopEmail = '';
    _shopLogo = '';
    notifyListeners();
  }
}

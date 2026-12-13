import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/supabase_config.dart';
import 'supabase_service.dart';

/// Super Admin API client for `/api/admin/*` endpoints.
class AdminService {
  static final AdminService _instance = AdminService._internal();
  factory AdminService() => _instance;
  AdminService._internal();

  final SupabaseService _supabase = SupabaseService();

  dynamic _parseData(http.Response res, String fallbackError) {
    Map<String, dynamic>? body;
    try {
      body = jsonDecode(res.body) as Map<String, dynamic>?;
    } catch (_) {}

    if (res.statusCode >= 200 && res.statusCode < 300 && body != null) {
      if (body['success'] == true) {
        return body['data'];
      }
      throw Exception(body['message'] ?? fallbackError);
    }
    throw Exception(body?['message'] ?? body?['error'] ?? '$fallbackError (HTTP ${res.statusCode})');
  }

  Future<Map<String, dynamic>> getDashboard() async {
    final res = await _supabase.authedGet(Uri.parse('${SupabaseConfig.apiUrl}/admin/dashboard'));
    final data = _parseData(res, 'Failed to load admin dashboard');
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<List<Map<String, dynamic>>> getShops() async {
    final res = await _supabase.authedGet(Uri.parse('${SupabaseConfig.apiUrl}/admin/shops'));
    final data = _parseData(res, 'Failed to load shops');
    if (data is List) return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return [];
  }

  Future<void> approveShop(int shopId, {String? reason}) async {
    final res = await _supabase.authedPost(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/shops/$shopId/approve'),
      {if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim()},
    );
    _parseData(res, 'Failed to approve shop');
  }

  Future<void> rejectShop(int shopId, {required String reason}) async {
    final res = await _supabase.authedPost(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/shops/$shopId/reject'),
      {'reason': reason.trim()},
    );
    _parseData(res, 'Failed to reject shop');
  }

  Future<void> setShopStatus(int shopId, String status, {String? reason}) async {
    final res = await _supabase.authedPatch(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/shops/$shopId/status'),
      {
        'status': status,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
    _parseData(res, 'Failed to update shop status');
  }

  Future<List<Map<String, dynamic>>> getOwners() async {
    final res = await _supabase.authedGet(Uri.parse('${SupabaseConfig.apiUrl}/admin/owners'));
    final data = _parseData(res, 'Failed to load owners');
    if (data is List) return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return [];
  }

  Future<void> setOwnerStatus(int ownerId, String status, {String? reason}) async {
    final res = await _supabase.authedPatch(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/owners/$ownerId/status'),
      {
        'status': status,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
    _parseData(res, 'Failed to update owner status');
  }

  Future<List<Map<String, dynamic>>> getCategories() async {
    final res = await _supabase.authedGet(Uri.parse('${SupabaseConfig.apiUrl}/admin/categories'));
    final data = _parseData(res, 'Failed to load categories');
    if (data is List) return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return [];
  }

  Future<Map<String, dynamic>> createCategory({
    required String name,
    String? alias,
    String status = 'active',
  }) async {
    final res = await _supabase.authedPost(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/categories'),
      {
        'name': name.trim(),
        if (alias != null && alias.trim().isNotEmpty) 'alias': alias.trim().toUpperCase(),
        'status': status,
      },
    );
    final data = _parseData(res, 'Failed to create category');
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateCategory(
    int id, {
    String? name,
    String? alias,
    String? status,
  }) async {
    final res = await _supabase.authedPut(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/categories/$id'),
      {
        if (name != null) 'name': name.trim(),
        if (alias != null) 'alias': alias.trim().toUpperCase(),
        if (status != null) 'status': status,
      },
    );
    final data = _parseData(res, 'Failed to update category');
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<void> deleteCategory(int id) async {
    final res = await _supabase.authedDelete(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/categories/$id'),
    );
    _parseData(res, 'Failed to delete category');
  }

  Future<Map<String, dynamic>> createSubcategory(
    int categoryId, {
    required String name,
    String status = 'active',
  }) async {
    final res = await _supabase.authedPost(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/categories/$categoryId/subcategories'),
      {'name': name.trim(), 'status': status},
    );
    final data = _parseData(res, 'Failed to create subcategory');
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateSubcategory(
    int subId, {
    String? name,
    String? status,
  }) async {
    final res = await _supabase.authedPut(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/subcategories/$subId'),
      {
        if (name != null) 'name': name.trim(),
        if (status != null) 'status': status,
      },
    );
    final data = _parseData(res, 'Failed to update subcategory');
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<void> deleteSubcategory(int subId) async {
    final res = await _supabase.authedDelete(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/subcategories/$subId'),
    );
    _parseData(res, 'Failed to delete subcategory');
  }

  Future<int> broadcastNotification({
    required String targetAudience,
    required String title,
    required String message,
    int? ownerId,
  }) async {
    final res = await _supabase.authedPost(
      Uri.parse('${SupabaseConfig.apiUrl}/admin/notifications/broadcast'),
      {
        'target_audience': targetAudience,
        'title': title.trim(),
        'message': message.trim(),
        if (ownerId != null) 'owner_id': ownerId,
      },
    );
    final data = _parseData(res, 'Failed to send broadcast');
    if (data is Map && data['count'] != null) {
      return int.tryParse('${data['count']}') ?? 0;
    }
    return 0;
  }
}

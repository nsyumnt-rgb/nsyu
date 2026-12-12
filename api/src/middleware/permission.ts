import { Request, Response, NextFunction } from "express";
import { Op } from "sequelize";
import { RolePermission, RoleFieldPermission, ShopModule } from "../models";
import { ActionName, ModuleName, SensitiveField, toCanonicalModule } from "../config/permissions";
import { lockedMenusForShop } from "../utils/platformSettings";

/**
 * Backend API permission enforcement for dynamic RBAC.
 *
 * Rules:
 * 1. Super Admin: Full system control across all shops and modules.
 * 2. Owner: Full shop access to own shop modules, blocked from platform modules.
 * 3. Staff: Checked dynamically against role_permissions in DB + shop_modules enabled.
 * 4. User (Customer): Limited to customer portal operations (catalog view, self orders).
 */
export async function hasModulePermission(
  req: Request,
  module: ModuleName | string,
  action: ActionName
): Promise<{ allowed: boolean; status?: number; code?: string; message?: string }> {
  const auth = req.auth;
  if (!auth) return { allowed: false, status: 401, message: "Authentication required" };

  const canonicalModule = toCanonicalModule(module);
  if (auth.isSuperAdmin) return { allowed: true };

  const SUPER_ADMIN_ONLY_MODULES = ["all_shops", "subscriptions", "system_settings"];
  if (SUPER_ADMIN_ONLY_MODULES.includes(canonicalModule)) {
    return { allowed: false, status: 403, message: `Only Super Admin can access the ${canonicalModule} module` };
  }

  if (auth.isCustomer || auth.roleCode === "user" || auth.roleName === "User") {
    if (canonicalModule === "products" && action === "view") return { allowed: true };
    if (canonicalModule === "orders" && (action === "view" || action === "create")) return { allowed: true };
    return { allowed: false, status: 403, message: "Customer access is restricted to customer portal features only" };
  }

  if (auth.shopId) {
    const locked = await lockedMenusForShop(auth.shopId);
    if (locked.includes(String(module))) {
      return {
        allowed: false,
        status: 403,
        code: "MENU_DISABLED_BY_PLATFORM",
        message: "This section has been switched off for your shop by the platform. Contact NSYU support.",
      };
    }
  }

  if (auth.isOwner) return { allowed: true };

  if (!auth.roleId) {
    return { allowed: false, status: 403, message: "No role assigned for this shop" };
  }

  if (auth.shopId) {
    try {
      const shopMod = await ShopModule.findOne({
        where: { shop_id: auth.shopId, module_code: canonicalModule },
      });
      if (shopMod && !shopMod.is_enabled) {
        return { allowed: false, status: 403, message: `Module ${canonicalModule} is deactivated for this shop` };
      }
    } catch {
      // Fallback gracefully if shop_modules lookup fails
    }
  }

  const permissions = await RolePermission.findAll({
    where: {
      role_id: auth.roleId,
      [Op.or]: [{ module: canonicalModule }, { module: module }],
    },
  });

  const columnMap: Record<ActionName, keyof RolePermission> = {
    view: "can_view",
    create: "can_create",
    edit: "can_edit",
    delete: "can_delete",
  };

  const allowed = permissions.some((p: any) => Boolean((p as any)[columnMap[action]]));
  if (!allowed) {
    return { allowed: false, status: 403, message: `You do not have permission to ${action} ${canonicalModule}` };
  }
  return { allowed: true };
}

export function requirePermission(module: ModuleName | string, action: ActionName) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const check = await hasModulePermission(req, module, action);
    if (!check.allowed) {
      return res.status(check.status || 403).json({
        success: false,
        ...(check.code ? { code: check.code } : {}),
        message: check.message || "Permission denied",
      });
    }
    return next();
  };
}

/**
 * Self-service routes (viewing own attendance, orders, profile):
 * Allows the user if the record belongs to them, or falls back to requirePermission.
 */
export function requireSelfOrPermission(
  module: ModuleName | string,
  action: ActionName,
  resolveTargetEmployeeId: (req: Request) => number | undefined
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) return res.status(401).json({ success: false, message: "Authentication required" });

    if (auth.isSuperAdmin) return next();
    if (auth.isOwner) return next();

    const targetEmployeeId = resolveTargetEmployeeId(req);
    const isSelf = targetEmployeeId === undefined || targetEmployeeId === auth.employeeId;
    if (isSelf) return next();

    return requirePermission(module, action)(req, res, next);
  };
}

/**
 * Loads allowed sensitive fields (purchase_price, profit, etc.) for current role.
 */
export async function getAllowedFields(
  req: Request,
  fields: SensitiveField[]
): Promise<Record<SensitiveField, boolean>> {
  const result = {} as Record<SensitiveField, boolean>;

  // Super Admin & Owner see everything
  if (req.auth?.isSuperAdmin || req.auth?.isOwner) {
    fields.forEach((f) => (result[f] = true));
    return result;
  }

  if (!req.auth?.roleId) {
    fields.forEach((f) => (result[f] = false));
    return result;
  }

  const rows = await RoleFieldPermission.findAll({
    where: { role_id: req.auth.roleId, field: fields },
  });

  const allowedSet = new Set(rows.filter((r) => r.allowed).map((r) => r.field));
  fields.forEach((f) => (result[f] = allowedSet.has(f)));
  return result;
}

export function stripFields<T extends Record<string, any>>(
  record: T,
  allowed: Record<string, boolean>
): T {
  const copy = { ...record };
  for (const [field, isAllowed] of Object.entries(allowed)) {
    if (!isAllowed && field in copy) {
      delete copy[field];
    }
  }
  return copy;
}

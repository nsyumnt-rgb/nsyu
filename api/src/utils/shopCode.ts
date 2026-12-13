import { Shop } from "../models";

/**
 * Builds a shop code from shop name + pincode (e.g. "NSYU-226001").
 * Falls back to 4 random digits when no pincode is provided.
 */
export function buildBaseShopCode(shopName: string, pincode?: string | null): string {
  const cleanName = String(shopName || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const cleanPin = String(pincode || "")
    .replace(/[^0-9]/g, "")
    .slice(0, 6);

  if (cleanPin.length > 0) {
    // Shop.code column is VARCHAR(30); keep prefix <= 20 chars so "-<pin>" + optional "-99" always fits.
    const prefix = (cleanName || "SHOP").slice(0, 20);
    return `${prefix}-${cleanPin}`;
  }

  const prefix = (cleanName || "NSYU").slice(0, 12);
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** Ensures the generated shop code is unique within an owner's account (max 30 chars). */
export async function generateUniqueShopCode(params: {
  ownerId: number;
  shopName: string;
  pincode?: string | null;
}): Promise<string> {
  const base = buildBaseShopCode(params.shopName, params.pincode);
  const exists = await Shop.findOne({ where: { owner_id: params.ownerId, code: base } });
  if (!exists) return base;

  for (let i = 2; i <= 99; i++) {
    const suffix = `-${i}`;
    const candidate = `${base.slice(0, 30 - suffix.length)}${suffix}`;
    const clash = await Shop.findOne({ where: { owner_id: params.ownerId, code: candidate } });
    if (!clash) return candidate;
  }
  return `${base.slice(0, 25)}-${Date.now().toString().slice(-4)}`;
}

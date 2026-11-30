import { PlatformSetting } from "../models/Platform";

/**
 * Platform-wide settings the super admin controls. Stored one key per row in
 * platform_settings (JSON text). Reads are cached briefly; writes clear the cache.
 */
export interface PlatformSettings {
  platform_name: string;
  support_email: string;
  support_phone: string;
  /** New owners can sign up from the website/app. */
  allow_shop_signup: boolean;
  /** New shops go live at once instead of waiting for approval. */
  auto_approve_shops: boolean;
  /** Message shown to every shop owner (empty = none). */
  announcement: string;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platform_name: "NSYU",
  support_email: "",
  support_phone: "",
  allow_shop_signup: true,
  auto_approve_shops: false,
  announcement: "",
};

/**
 * Menus the super admin can switch off. Codes are the module names the API and
 * the website already check (requirePermission / usePermission).
 */
export const LOCKABLE_MENUS = [
  { code: "billing", label: "POS Billing", description: "Counter billing screen" },
  { code: "sales", label: "Sales invoices", description: "Bills list, invoices and returns" },
  { code: "products", label: "Products", description: "Product catalogue" },
  { code: "inventory", label: "Inventory & stock", description: "Stock, transfers and low stock" },
  { code: "customers", label: "Customers & messages", description: "Customers, khata and messaging" },
  { code: "orders", label: "Orders", description: "Online and counter orders" },
  { code: "reports", label: "Reports", description: "Sales, stock and financial reports" },
  { code: "purchase", label: "Purchases", description: "Purchase bills from suppliers" },
  { code: "suppliers", label: "Suppliers", description: "Supplier list and supplier khata" },
] as const;
export const LOCKABLE_MENU_CODES: string[] = LOCKABLE_MENUS.map((m) => m.code);

/** Menus switched off for every shop, and per shop. */
export interface MenuLocks {
  global: string[];
  shops: Record<string, string[]>;
}

const TTL_MS = 15_000;
let cache: { at: number; settings: PlatformSettings; locks: MenuLocks } | null = null;

function parse<T>(raw: string | undefined, fallback: T): T {
  if (raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function load() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;
  let rows: PlatformSetting[] = [];
  try {
    rows = await PlatformSetting.findAll();
  } catch {
    // Table not ready yet: behave as defaults so nothing is blocked.
  }
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const settings = { ...DEFAULT_PLATFORM_SETTINGS };
  (Object.keys(DEFAULT_PLATFORM_SETTINGS) as (keyof PlatformSettings)[]).forEach((k) => {
    (settings as any)[k] = parse(byKey.get(k), DEFAULT_PLATFORM_SETTINGS[k]);
  });
  const rawLocks = parse<MenuLocks>(byKey.get("menu_locks"), { global: [], shops: {} });
  const locks: MenuLocks = {
    global: Array.isArray(rawLocks.global) ? rawLocks.global.filter((c) => LOCKABLE_MENU_CODES.includes(c)) : [],
    shops: rawLocks.shops && typeof rawLocks.shops === "object" ? rawLocks.shops : {},
  };
  cache = { at: Date.now(), settings, locks };
  return cache;
}

export function clearPlatformSettingsCache() {
  cache = null;
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  return (await load()).settings;
}

export async function getMenuLocks(): Promise<MenuLocks> {
  return (await load()).locks;
}

/** Menu codes the super admin has switched off for this shop (globally or for the shop). */
export async function lockedMenusForShop(shopId?: number | null): Promise<string[]> {
  const locks = await getMenuLocks();
  const own = shopId ? locks.shops[String(shopId)] || [] : [];
  return Array.from(new Set([...locks.global, ...own])).filter((c) => LOCKABLE_MENU_CODES.includes(c));
}

async function writeKey(key: string, value: unknown, by?: number | null) {
  const text = JSON.stringify(value);
  const row = await PlatformSetting.findByPk(key);
  if (row) await row.update({ value: text, updated_by: by ?? null });
  else await PlatformSetting.create({ key, value: text, updated_by: by ?? null });
}

export async function savePlatformSettings(patch: Partial<PlatformSettings>, by?: number | null) {
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_PLATFORM_SETTINGS) await writeKey(k, v, by);
  }
  clearPlatformSettingsCache();
  return getPlatformSettings();
}

export async function saveMenuLocks(locks: MenuLocks, by?: number | null) {
  await writeKey("menu_locks", locks, by);
  clearPlatformSettingsCache();
  return getMenuLocks();
}

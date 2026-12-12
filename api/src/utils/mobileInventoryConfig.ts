import { Transaction } from "sequelize";
import { Category, ProductGroup } from "../models";

export interface CategoryAttributeField {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "boolean";
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

export interface MobileCategorySpec {
  name: string;
  alias: string;
  icon: string;
  supportsCompatibility?: boolean;
  fields: CategoryAttributeField[];
}

export const DEFAULT_MOBILE_CATEGORIES: MobileCategorySpec[] = [
  {
    name: "Mobile Phones",
    alias: "MP",
    icon: "📱",
    fields: [
      { key: "model", label: "Model", type: "text", required: true, placeholder: "e.g. iPhone 15 Pro" },
      { key: "ram", label: "RAM", type: "text", placeholder: "e.g. 8GB" },
      { key: "storage", label: "Storage", type: "text", placeholder: "e.g. 128GB" },
      { key: "color", label: "Color", type: "text", placeholder: "e.g. Black Titanium" },
      { key: "imei", label: "IMEI / Serial Number", type: "text", placeholder: "15-digit IMEI or Serial" },
      { key: "warranty", label: "Warranty", type: "text", placeholder: "e.g. 1 Year Brand Warranty" },
    ],
  },
  {
    name: "Tempered Glass",
    alias: "TG",
    icon: "🛡️",
    supportsCompatibility: true,
    fields: [
      { key: "glass_type", label: "Glass Type", type: "select", options: ["2.5D", "5D", "9D", "11D", "UV Curved", "Edge-to-Edge", "Matte", "Standard"] },
      { key: "finish", label: "Finish", type: "select", options: ["Clear", "Matte", "Anti-Glare", "Anti-Blue", "HD Glossy"] },
      { key: "thickness", label: "Thickness", type: "text", placeholder: "e.g. 0.33mm" },
    ],
  },
  {
    name: "Privacy Glass",
    alias: "PG",
    icon: "🕶️",
    supportsCompatibility: true,
    fields: [
      { key: "glass_type", label: "Glass Type", type: "select", options: ["Privacy 9D", "Privacy 11D", "Anti-Spy UV", "Matte Privacy", "Edge-to-Edge Privacy"] },
      { key: "finish", label: "Finish", type: "select", options: ["Anti-Spy Matte", "Anti-Spy Clear", "28-Degree Privacy"] },
      { key: "thickness", label: "Thickness", type: "text", placeholder: "e.g. 0.33mm" },
    ],
  },
  {
    name: "Camera Glass",
    alias: "CG",
    icon: "📷",
    supportsCompatibility: true,
    fields: [
      { key: "glass_type", label: "Ring / Lens Type", type: "select", options: ["Individual Ring", "Full Plate", "Sapphire Ring", "Metal Frame"] },
      { key: "finish", label: "Finish", type: "select", options: ["Clear", "Black Ring", "Titanium Ring", "Glitter"] },
      { key: "thickness", label: "Thickness", type: "text", placeholder: "e.g. 0.25mm" },
    ],
  },
  {
    name: "Folder / Back Cover",
    alias: "FB",
    icon: "📲",
    supportsCompatibility: true,
    fields: [
      { key: "folder_type", label: "Folder / Cover Type", type: "select", options: ["Back Cover", "Flip Cover", "MagSafe Case", "Silicone Case", "Armor Case", "Transparent Case", "Wallet Folder"] },
      { key: "color", label: "Color", type: "text", placeholder: "e.g. Midnight Blue" },
      { key: "material", label: "Material", type: "select", options: ["Silicone", "TPU", "Polycarbonate", "PU Leather", "Hybrid", "Aramid"] },
    ],
  },
  {
    name: "Charger",
    alias: "CH",
    icon: "🔌",
    fields: [
      { key: "wattage", label: "Wattage (W)", type: "number", placeholder: "e.g. 20" },
      { key: "connector_type", label: "Connector Type", type: "select", options: ["USB-C", "USB-A", "Dual Port (USB-C + USB-A)", "Lightning", "Micro USB"] },
      { key: "output", label: "Output", type: "text", placeholder: "e.g. 5V/3A, 9V/2.22A" },
      { key: "fast_charging", label: "Fast Charging Support", type: "select", options: ["Yes (PD / QC)", "PD 3.0", "Quick Charge 3.0", "SuperVOOC / Dash", "No (Standard)"] },
    ],
  },
  {
    name: "Data Cable",
    alias: "DC",
    icon: "🔗",
    fields: [
      { key: "cable_type", label: "Cable Type", type: "select", options: ["Braided", "TPE", "Silicone", "Flat", "Standard"] },
      { key: "connector", label: "Connector", type: "select", options: ["USB-A to USB-C", "USB-C to USB-C", "USB-A to Lightning", "USB-C to Lightning", "USB-A to Micro USB", "3-in-1"] },
      { key: "length", label: "Length", type: "text", placeholder: "e.g. 1m / 1.5m / 2m" },
      { key: "wattage", label: "Wattage (W)", type: "number", placeholder: "e.g. 65" },
    ],
  },
  {
    name: "Earphones",
    alias: "EP",
    icon: "🎧",
    fields: [
      { key: "earphone_type", label: "Type", type: "select", options: ["TWS Earbuds", "Neckband", "Wired 3.5mm", "Wired Type-C", "Over-Ear Headphone"] },
      { key: "color", label: "Color", type: "text", placeholder: "e.g. Black" },
      { key: "warranty", label: "Warranty", type: "text", placeholder: "e.g. 6 Months" },
    ],
  },
  {
    name: "Power Bank",
    alias: "PB",
    icon: "🔋",
    fields: [
      { key: "capacity", label: "Capacity", type: "text", placeholder: "e.g. 10000mAh / 20000mAh" },
      { key: "output_wattage", label: "Output Wattage (W)", type: "number", placeholder: "e.g. 22.5" },
      { key: "ports", label: "Number of Ports", type: "number", placeholder: "e.g. 3" },
    ],
  },
  {
    name: "Mobile Accessories",
    alias: "MA",
    icon: "📦",
    supportsCompatibility: true,
    fields: [
      { key: "model", label: "Model / Spec", type: "text", placeholder: "e.g. MagSafe Ring / Stand" },
      { key: "color", label: "Color", type: "text", placeholder: "e.g. Silver" },
    ],
  },
  {
    name: "Other Products",
    alias: "OP",
    icon: "🛒",
    fields: [
      { key: "model", label: "Model / Spec", type: "text", placeholder: "Optional model or spec" },
      { key: "color", label: "Color", type: "text", placeholder: "Optional color" },
    ],
  },
];

export const UNIT_PRECISION: Record<string, number> = {
  PCS: 0,
  BOX: 0,
  SET: 0,
  PAIR: 0,
  UNIT: 0,
  KG: 3,
  MTR: 2,
  LTR: 2,
};

export const ALLOWED_UNITS = Object.keys(UNIT_PRECISION);

export function getCategorySpecByName(name?: string | null): MobileCategorySpec | undefined {
  if (!name) return undefined;
  const norm = name.trim().toLowerCase();
  const exact = DEFAULT_MOBILE_CATEGORIES.find((c) => c.name.toLowerCase() === norm);
  if (exact) return exact;
  if (norm.includes("mobile phone") || norm === "mobile" || norm === "phones" || norm === "smartphone") {
    return DEFAULT_MOBILE_CATEGORIES[0];
  }
  if (norm.includes("privacy")) return DEFAULT_MOBILE_CATEGORIES[2];
  if (norm.includes("camera glass") || norm.includes("camera lens")) return DEFAULT_MOBILE_CATEGORIES[3];
  if (norm.includes("tempered") || norm.includes("glass")) return DEFAULT_MOBILE_CATEGORIES[1];
  if (norm.includes("folder") || norm.includes("back cover") || norm.includes("cover") || norm.includes("case")) {
    return DEFAULT_MOBILE_CATEGORIES[4];
  }
  if (norm.includes("charger") || norm.includes("adapter")) return DEFAULT_MOBILE_CATEGORIES[5];
  if (norm.includes("cable")) return DEFAULT_MOBILE_CATEGORIES[6];
  if (norm.includes("earphone") || norm.includes("earbud") || norm.includes("neckband") || norm.includes("headphone")) {
    return DEFAULT_MOBILE_CATEGORIES[7];
  }
  if (norm.includes("power bank") || norm.includes("powerbank")) return DEFAULT_MOBILE_CATEGORIES[8];
  if (norm.includes("accessor")) return DEFAULT_MOBILE_CATEGORIES[9];
  return undefined;
}

export async function ensureDefaultMobileCategories(ownerId: number, transaction?: Transaction) {
  const existing = await Category.findAll({ where: { owner_id: ownerId }, transaction });
  const existingByLower = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c]));
  const created: Category[] = [];

  for (const spec of DEFAULT_MOBILE_CATEGORIES) {
    if (!existingByLower.has(spec.name.toLowerCase())) {
      const cat = await Category.create(
        {
          owner_id: ownerId,
          name: spec.name,
          alias: spec.alias,
          icon: spec.icon,
          status: "active",
        },
        { transaction }
      );
      created.push(cat);
    }
  }
  return { total: existing.length + created.length, createdCount: created.length, created };
}

/**
 * Resolves or creates a ProductGroup (Company / Brand master) for an owner so
 * Product Group -> Model Group relationships remain normalized while preserving
 * plain string `brand` columns for backward compatibility.
 */
export async function resolveOrCreateProductGroup(params: {
  ownerId: number;
  productGroupId?: number | null;
  companyName?: string | null;
  transaction?: Transaction;
}): Promise<{ id: number; name: string } | null> {
  const { ownerId, productGroupId, companyName, transaction } = params;

  if (productGroupId) {
    const byId = await ProductGroup.findOne({
      where: { id: Number(productGroupId), owner_id: ownerId },
      transaction,
    });
    if (!byId) {
      throw Object.assign(new Error("Product Group (Company) not found"), { status: 404 });
    }
    return { id: byId.id, name: byId.name };
  }

  const clean = String(companyName || "").trim();
  if (!clean) return null;

  const existing = await ProductGroup.findAll({
    where: { owner_id: ownerId },
    transaction,
  });
  const match = existing.find((g) => g.name.trim().toLowerCase() === clean.toLowerCase());
  if (match) return { id: match.id, name: match.name };

  const created = await ProductGroup.create(
    {
      owner_id: ownerId,
      name: clean.slice(0, 100),
      status: "active",
    },
    { transaction }
  );
  return { id: created.id, name: created.name };
}

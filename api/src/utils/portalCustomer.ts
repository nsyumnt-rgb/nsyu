import type { Request } from "express";
import { Customer } from "../models";

export interface PortalCustomer {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  shop_id: number | null;
  shopId: number | null;
}

/**
 * The signed-in portal customer with the details controllers need.
 *
 * requireCustomer sets req.customer = { customerId, shopId, ownerId,
 * accountId, phone } (no id/name/email), so code that read
 * `req.customer.id` always saw undefined and answered 401, which signed the
 * customer out of the portal. Returns null when no customer is signed in.
 */
export async function portalCustomer(req: Request): Promise<PortalCustomer | null> {
  const c: any = (req as any).customer;
  const id = c?.customerId ?? c?.id;
  if (!id) return null;
  const row: any = await Customer.findByPk(id, { attributes: ["id", "name", "email", "phone"] });
  if (!row) return null;
  const shopId = c.shopId ?? c.shop_id ?? null;
  return {
    id: row.id,
    name: row.name,
    email: row.email || null,
    phone: row.phone || c.phone || null,
    shop_id: shopId,
    shopId,
  };
}

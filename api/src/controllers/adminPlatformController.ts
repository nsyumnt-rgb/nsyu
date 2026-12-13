import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { Op, fn, col, literal } from "sequelize";
import sequelize from "../config/database";
import {
  Owner,
  Shop,
  Employee,
  Customer,
  CustomerAccount,
  Product,
  Order,
  Sale,
  PlatformAuditLog,
} from "../models";
import { Payment } from "../models/Payment";
import { CustomerSupportTicket } from "../models/CustomerSupportTicket";
import {
  SubscriptionPlan,
  ShopSubscription,
  SubscriptionPayment,
  BILLING_PERIODS,
  type BillingPeriod,
} from "../models/Platform";
import {
  DEFAULT_PLATFORM_SETTINGS,
  LOCKABLE_MENUS,
  LOCKABLE_MENU_CODES,
  getMenuLocks,
  getPlatformSettings,
  saveMenuLocks,
  savePlatformSettings,
  type PlatformSettings,
} from "../utils/platformSettings";
import { relayEnabled } from "../utils/mailer";

/* ─────────────────────────── helpers ─────────────────────────── */

const like = () => (sequelize.getDialect() === "postgres" ? Op.iLike : Op.like);

function paging(req: Request, maxLimit = 100) {
  const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(String(req.query.limit || "25"), 10) || 25));
  return { page, limit, offset: (page - 1) * limit };
}

function q(req: Request) {
  return String(req.query.q || "").trim().slice(0, 100);
}

function idParam(req: Request, name = "id") {
  const n = Number(req.params[name]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function audit(req: Request, action: string, targetType: string, targetId?: number | null, targetName?: string | null, details: Record<string, any> = {}) {
  try {
    const ip = ((req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "").split(",")[0].trim();
    await PlatformAuditLog.create({
      super_admin_id: req.auth?.ownerId || 0,
      super_admin_email: (req.auth as any)?.email || "super_admin",
      action,
      target_type: targetType,
      target_id: targetId || null,
      target_name: targetName || null,
      details,
      ip_address: ip || "unknown",
    } as any);
  } catch (err) {
    console.error("platform audit log failed:", err);
  }
}

function fail(res: Response, err: unknown, what: string) {
  console.error(`admin ${what} failed:`, err);
  return res.status(500).json({ success: false, message: `Could not ${what}` });
}

/** Shop names by id, for lists that only carry shop_id. */
async function shopNames(ids: number[]) {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map<number, { name: string; code: string }>();
  const shops = await Shop.findAll({ where: { id: unique }, attributes: ["id", "name", "code"] });
  return new Map(shops.map((s) => [s.id, { name: s.name, code: s.code }]));
}

async function ownerNames(ids: number[]) {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map<number, { name: string; email: string }>();
  const owners = await Owner.findAll({ where: { id: unique }, attributes: ["id", "name", "email"] });
  return new Map(owners.map((o) => [o.id, { name: o.name, email: o.email }]));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ─────────────────────────── Users ─────────────────────────── */

/** PUT /admin/owners/:id — edit an owner's name, email and phone. */
export async function updateAdminOwner(req: Request, res: Response) {
  try {
    const id = idParam(req);
    const owner = id ? await Owner.findByPk(id) : null;
    if (!owner || owner.is_super_admin) return res.status(404).json({ success: false, message: "Owner not found" });

    const patch: Record<string, any> = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim().replace(/\s+/g, " ");
      if (name.length < 2 || name.length > 150) return res.status(400).json({ success: false, message: "Name must be 2–150 characters" });
      patch.name = name;
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return res.status(400).json({ success: false, message: "Enter a valid email address" });
      const taken = await Owner.findOne({ where: { email, id: { [Op.ne]: owner.id } } });
      if (taken) return res.status(409).json({ success: false, message: "Another account already uses this email" });
      patch.email = email;
    }
    if (req.body.phone !== undefined) {
      const phone = String(req.body.phone || "").trim();
      if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) return res.status(400).json({ success: false, message: "Enter a valid phone number" });
      patch.phone = phone || null;
    }
    const before = { name: owner.name, email: owner.email, phone: (owner as any).phone };
    await owner.update(patch);
    await audit(req, "owner_updated", "owner", owner.id, owner.name, { before, after: patch });
    const { password: _p, ...data } = owner.toJSON() as any;
    return res.json({ success: true, message: "Owner updated", data });
  } catch (err) {
    return fail(res, err, "update the owner");
  }
}

/** GET /admin/owners/:id/shops */
export async function getAdminOwnerShops(req: Request, res: Response) {
  try {
    const id = idParam(req);
    if (!id) return res.status(400).json({ success: false, message: "Invalid owner" });
    const shops = await Shop.findAll({ where: { owner_id: id }, attributes: ["id", "name", "code", "status", "phone", "email", "created_at"], order: [["id", "ASC"]] });
    return res.json({ success: true, data: shops });
  } catch (err) {
    return fail(res, err, "load the owner's shops");
  }
}

/** GET /admin/users?type=staff|customers — staff of every shop, or customer accounts. */
export async function getAdminUsers(req: Request, res: Response) {
  try {
    const type = String(req.query.type || "staff");
    const { page, limit, offset } = paging(req);
    const term = q(req);
    const L = like();

    if (type === "staff") {
      const where: any = {};
      if (term) where[Op.or] = [{ name: { [L]: `%${term}%` } }, { email: { [L]: `%${term}%` } }, { phone: { [L]: `%${term}%` } }];
      if (req.query.status) where.status = String(req.query.status);
      const { rows, count } = await Employee.findAndCountAll({
        where,
        attributes: { exclude: ["password"] },
        order: [["id", "DESC"]],
        limit,
        offset,
      });
      const owners = await ownerNames(rows.map((r) => r.owner_id));
      const data = rows.map((r) => ({ ...(r.toJSON() as any), owner: owners.get(r.owner_id) || null }));
      return res.json({ success: true, data, pagination: { page, limit, total: count } });
    }

    if (type === "customers") {
      const where: any = {};
      if (term) where[Op.or] = [{ phone: { [L]: `%${term}%` } }, { email: { [L]: `%${term}%` } }, { "$customer.name$": { [L]: `%${term}%` } }];
      if (req.query.status) where.status = String(req.query.status);
      const { rows, count } = await CustomerAccount.findAndCountAll({
        where,
        attributes: { exclude: ["password_hash"] },
        include: [{ model: Customer, as: "customer", attributes: ["id", "name"] }],
        order: [["id", "DESC"]],
        limit,
        offset,
        subQuery: false,
      });
      const shops = await shopNames(rows.map((r) => r.shop_id));
      const data = rows.map((r) => {
        const j = r.toJSON() as any;
        return { ...j, name: j.customer?.name || null, shop: shops.get(r.shop_id) || null };
      });
      return res.json({ success: true, data, pagination: { page, limit, total: count } });
    }

    return res.status(400).json({ success: false, message: "type must be staff or customers" });
  } catch (err) {
    return fail(res, err, "load users");
  }
}

/** PATCH /admin/users/:type/:id/status — block or unblock a staff login or a customer account. */
export async function setAdminUserStatus(req: Request, res: Response) {
  try {
    const type = req.params.type;
    const id = idParam(req);
    const status = String(req.body.status || "");
    if (!id) return res.status(400).json({ success: false, message: "Invalid user" });

    if (type === "staff") {
      if (!["active", "inactive"].includes(status)) return res.status(400).json({ success: false, message: "status must be active or inactive" });
      const emp = await Employee.findByPk(id);
      if (!emp) return res.status(404).json({ success: false, message: "Staff member not found" });
      await emp.update({ status: status as any });
      await audit(req, status === "active" ? "staff_unblocked" : "staff_blocked", "employee", emp.id, emp.name);
      return res.json({ success: true, message: status === "active" ? "Staff login allowed" : "Staff login blocked" });
    }
    if (type === "customers") {
      if (!["active", "disabled"].includes(status)) return res.status(400).json({ success: false, message: "status must be active or disabled" });
      const acc = await CustomerAccount.findByPk(id);
      if (!acc) return res.status(404).json({ success: false, message: "Customer account not found" });
      await acc.update({ status: status as any });
      await audit(req, status === "active" ? "customer_unblocked" : "customer_blocked", "customer_account", acc.id, acc.phone);
      return res.json({ success: true, message: status === "active" ? "Customer can sign in again" : "Customer account blocked" });
    }
    return res.status(400).json({ success: false, message: "Unknown user type" });
  } catch (err) {
    return fail(res, err, "change the user's status");
  }
}

/* ─────────────────────────── Products ─────────────────────────── */

/** GET /admin/products — every product on the platform. */
export async function getAdminProducts(req: Request, res: Response) {
  try {
    const { page, limit, offset } = paging(req);
    const term = q(req);
    const L = like();
    const where: any = {};
    if (term) where[Op.or] = [{ name: { [L]: `%${term}%` } }, { sku: { [L]: `%${term}%` } }, { brand: { [L]: `%${term}%` } }];
    if (req.query.ownerId) where.owner_id = Number(req.query.ownerId) || 0;
    if (req.query.blocked === "true") where.admin_blocked = true;
    if (req.query.blocked === "false") where.admin_blocked = false;
    const { rows, count } = await Product.findAndCountAll({
      where,
      attributes: ["id", "owner_id", "name", "sku", "brand", "selling_price", "mrp", "status", "visibility", "admin_blocked", "admin_block_reason", "created_at"] as any,
      order: [["id", "DESC"]],
      limit,
      offset,
    });
    const owners = await ownerNames(rows.map((r) => r.owner_id));
    const data = rows.map((r) => ({ ...(r.toJSON() as any), owner: owners.get(r.owner_id) || null }));
    const blockedCount = await Product.count({ where: { admin_blocked: true } as any });
    return res.json({ success: true, data, pagination: { page, limit, total: count }, stats: { blocked: blockedCount } });
  } catch (err) {
    return fail(res, err, "load products");
  }
}

/** PATCH /admin/products/:id/block — hide a product from the marketplace (or show it again). */
export async function setAdminProductBlock(req: Request, res: Response) {
  try {
    const id = idParam(req);
    const product = id ? await Product.findByPk(id) : null;
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    const blocked = req.body.blocked === true;
    const reason = blocked ? String(req.body.reason || "").trim().slice(0, 255) : "";
    if (blocked && reason.length < 3) return res.status(400).json({ success: false, message: "Give a short reason for blocking" });
    await product.update({ admin_blocked: blocked, admin_block_reason: blocked ? reason : null } as any);
    await audit(req, blocked ? "product_blocked" : "product_unblocked", "product", product.id, product.name, blocked ? { reason } : {});
    return res.json({ success: true, message: blocked ? "Product hidden from the marketplace" : "Product visible again" });
  } catch (err) {
    return fail(res, err, "change the product");
  }
}

/* ─────────────────────── Orders & Transactions ─────────────────────── */

/** GET /admin/transactions?type=orders|sales|payments */
export async function getAdminTransactions(req: Request, res: Response) {
  try {
    const type = String(req.query.type || "orders");
    const { page, limit, offset } = paging(req);
    const term = q(req);
    const L = like();
    const shopId = Number(req.query.shopId) || 0;
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(`${String(req.query.to)}T23:59:59.999`) : null;
    const range = (field: string) => {
      const w: any = {};
      if (from && !isNaN(from.getTime())) w[Op.gte] = from;
      if (to && !isNaN(to.getTime())) w[Op.lte] = to;
      return Object.getOwnPropertySymbols(w).length ? { [field]: w } : {};
    };

    let model: any;
    let dateField: string;
    let amountField = "total_amount";
    const where: any = {};
    if (shopId) where.shop_id = shopId;

    if (type === "orders") {
      model = Order;
      dateField = "order_date";
      if (term) where[Op.or] = [{ order_number: { [L]: `%${term}%` } }, { status: { [L]: `%${term}%` } }];
      if (req.query.status) where.status = String(req.query.status);
    } else if (type === "sales") {
      model = Sale;
      dateField = "invoice_date";
      if (term) where.invoice_number = { [L]: `%${term}%` };
    } else if (type === "payments") {
      model = Payment;
      dateField = "payment_date";
      amountField = "amount";
      if (term) where[Op.or] = [{ transaction_id: { [L]: `%${term}%` } }, { reference_code: { [L]: `%${term}%` } }];
    } else {
      return res.status(400).json({ success: false, message: "type must be orders, sales or payments" });
    }
    Object.assign(where, range(dateField));

    const [{ rows, count }, totals] = await Promise.all([
      model.findAndCountAll({ where, order: [[dateField, "DESC"]], limit, offset }),
      model.findOne({ where, attributes: [[fn("COALESCE", fn("SUM", col(amountField)), 0), "sum"]], raw: true }),
    ]);
    const shops = await shopNames(rows.map((r: any) => r.shop_id));
    const custIds = Array.from(new Set(rows.map((r: any) => r.customer_id).filter(Boolean))) as number[];
    const customers = custIds.length ? await Customer.findAll({ where: { id: custIds }, attributes: ["id", "name", "phone"] }) : [];
    const custMap = new Map(customers.map((c: any) => [c.id, { name: c.name, phone: c.phone }]));
    const data = rows.map((r: any) => {
      const j = r.toJSON();
      return {
        id: j.id,
        number: j.order_number || j.invoice_number || j.reference_code || j.transaction_id || `#${j.id}`,
        date: j[dateField],
        amount: Number(j[amountField] || 0),
        status: j.status || j.payment_status || null,
        payment_status: j.payment_status || null,
        method: j.method || j.payment_method || null,
        type: j.type || j.order_type || null,
        shop: shops.get(j.shop_id) || null,
        shop_id: j.shop_id,
        customer: custMap.get(j.customer_id) || null,
      };
    });
    return res.json({ success: true, data, pagination: { page, limit, total: count }, totals: { count, amount: Number((totals as any)?.sum || 0) } });
  } catch (err) {
    return fail(res, err, "load transactions");
  }
}

/* ─────────────────────────── Menu Management ─────────────────────────── */

/** GET /admin/menus */
export async function getAdminMenus(_req: Request, res: Response) {
  try {
    const locks = await getMenuLocks();
    const shops = await Shop.findAll({ attributes: ["id", "name", "code", "status"], order: [["name", "ASC"]] });
    return res.json({
      success: true,
      data: {
        menus: LOCKABLE_MENUS,
        global: locks.global,
        shops: shops.map((s) => ({ id: s.id, name: s.name, code: s.code, status: s.status, locked: locks.shops[String(s.id)] || [] })),
      },
    });
  } catch (err) {
    return fail(res, err, "load menus");
  }
}

function cleanCodes(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  return Array.from(new Set(v.map(String).filter((c) => LOCKABLE_MENU_CODES.includes(c))));
}

/** PUT /admin/menus — menus switched off for every shop. */
export async function setAdminGlobalMenus(req: Request, res: Response) {
  try {
    const codes = cleanCodes(req.body.locked);
    if (!codes) return res.status(400).json({ success: false, message: "locked must be a list of menu codes" });
    const locks = await getMenuLocks();
    const saved = await saveMenuLocks({ ...locks, global: codes }, req.auth?.ownerId);
    await audit(req, "menus_updated_all_shops", "platform", null, "All shops", { locked: codes });
    return res.json({ success: true, message: "Menus updated for all shops", data: saved });
  } catch (err) {
    return fail(res, err, "save menus");
  }
}

/** PUT /admin/menus/shops/:shopId — menus switched off for one shop. */
export async function setAdminShopMenus(req: Request, res: Response) {
  try {
    const shopId = idParam(req, "shopId");
    const shop = shopId ? await Shop.findByPk(shopId) : null;
    if (!shop) return res.status(404).json({ success: false, message: "Shop not found" });
    const codes = cleanCodes(req.body.locked);
    if (!codes) return res.status(400).json({ success: false, message: "locked must be a list of menu codes" });
    const locks = await getMenuLocks();
    const shops = { ...locks.shops };
    if (codes.length) shops[String(shop.id)] = codes;
    else delete shops[String(shop.id)];
    const saved = await saveMenuLocks({ ...locks, shops }, req.auth?.ownerId);
    await audit(req, "menus_updated_shop", "shop", shop.id, shop.name, { locked: codes });
    return res.json({ success: true, message: `Menus updated for ${shop.name}`, data: saved });
  } catch (err) {
    return fail(res, err, "save menus");
  }
}

/* ─────────────────────────── Support & Complaints ─────────────────────────── */

/** GET /admin/tickets */
export async function getAdminTickets(req: Request, res: Response) {
  try {
    const { page, limit, offset } = paging(req);
    const term = q(req);
    const L = like();
    const where: any = {};
    if (req.query.status) where.status = String(req.query.status);
    if (req.query.priority) where.priority = String(req.query.priority);
    if (term) where[Op.or] = [{ ticket_number: { [L]: `%${term}%` } }, { subject: { [L]: `%${term}%` } }, { customer_name: { [L]: `%${term}%` } }, { customer_phone: { [L]: `%${term}%` } }];
    const [{ rows, count }, byStatus] = await Promise.all([
      CustomerSupportTicket.findAndCountAll({ where, order: [["id", "DESC"]], limit, offset }),
      CustomerSupportTicket.findAll({ attributes: ["status", [fn("COUNT", col("id")), "n"]], group: ["status"], raw: true }),
    ]);
    const shops = await shopNames(rows.map((r: any) => r.shop_id));
    const data = rows.map((r: any) => ({ ...r.toJSON(), shop: shops.get(r.shop_id) || null }));
    const counts: Record<string, number> = { open: 0, in_progress: 0, resolved: 0, closed: 0 };
    (byStatus as any[]).forEach((s) => (counts[s.status] = Number(s.n)));
    return res.json({ success: true, data, pagination: { page, limit, total: count }, counts });
  } catch (err) {
    return fail(res, err, "load complaints");
  }
}

const TICKET_STATUSES = ["open", "in_progress", "resolved", "closed"];

/** PATCH /admin/tickets/:id — reply as the platform and/or change the status. */
export async function updateAdminTicket(req: Request, res: Response) {
  try {
    const id = idParam(req);
    const ticket: any = id ? await CustomerSupportTicket.findByPk(id) : null;
    if (!ticket) return res.status(404).json({ success: false, message: "Complaint not found" });
    const text = String(req.body.reply || "").trim().slice(0, 2000);
    const status = req.body.status ? String(req.body.status) : "";
    if (!text && !status) return res.status(400).json({ success: false, message: "Write a reply or choose a status" });
    if (status && !TICKET_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Unknown status" });

    const updates: any = {};
    if (text) {
      updates.messages = [
        ...(((ticket.messages as any[]) || [])),
        { sender: "support", senderName: "NSYU Platform Support", text, timestamp: new Date().toISOString() },
      ];
    }
    if (status) {
      updates.status = status;
      updates.resolved_at = status === "resolved" || status === "closed" ? new Date() : null;
    } else if (text && ticket.status === "open") {
      updates.status = "in_progress";
    }
    await ticket.update(updates);
    await audit(req, "complaint_updated", "ticket", ticket.id, ticket.ticket_number, { status: updates.status, replied: Boolean(text) });
    return res.json({ success: true, message: "Complaint updated", data: ticket });
  } catch (err) {
    return fail(res, err, "update the complaint");
  }
}

/* ─────────────────────────── Reports & Analytics ─────────────────────────── */

function monthExpr(column: string) {
  const d = sequelize.getDialect();
  if (d === "postgres") return literal(`to_char(${column}, 'YYYY-MM')`);
  if (d === "sqlite") return literal(`strftime('%Y-%m', ${column})`);
  return literal(`DATE_FORMAT(${column}, '%Y-%m')`);
}

function lastMonths(n: number) {
  const out: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** GET /admin/analytics?months=12 */
export async function getAdminAnalytics(req: Request, res: Response) {
  try {
    const months = Math.min(24, Math.max(3, parseInt(String(req.query.months || "12"), 10) || 12));
    const keys = lastMonths(months);
    const since = new Date(`${keys[0]}-01T00:00:00`);

    const [salesByMonth, ordersByMonth, shopsByMonth, ownersByMonth, shopStatus, topShopsRaw, totalSales, subPaid] = await Promise.all([
      Sale.findAll({ where: { invoice_date: { [Op.gte]: since } }, attributes: [[monthExpr("invoice_date"), "m"], [fn("COUNT", col("id")), "n"], [fn("COALESCE", fn("SUM", col("total_amount")), 0), "amt"]], group: [literal("1") as any], raw: true }),
      Order.findAll({ where: { order_date: { [Op.gte]: since } }, attributes: [[monthExpr("order_date"), "m"], [fn("COUNT", col("id")), "n"]], group: [literal("1") as any], raw: true }),
      Shop.findAll({ where: { created_at: { [Op.gte]: since } } as any, attributes: [[monthExpr("created_at"), "m"], [fn("COUNT", col("id")), "n"]], group: [literal("1") as any], raw: true }),
      Owner.findAll({ where: { created_at: { [Op.gte]: since }, is_super_admin: false } as any, attributes: [[monthExpr("created_at"), "m"], [fn("COUNT", col("id")), "n"]], group: [literal("1") as any], raw: true }),
      Shop.findAll({ attributes: ["status", [fn("COUNT", col("id")), "n"]], group: ["status"], raw: true }),
      Sale.findAll({ where: { invoice_date: { [Op.gte]: since } }, attributes: ["shop_id", [fn("COUNT", col("id")), "n"], [fn("COALESCE", fn("SUM", col("total_amount")), 0), "amt"]], group: ["shop_id"], order: [[literal("3"), "DESC"]] as any, limit: 10, raw: true }),
      Sale.findOne({ attributes: [[fn("COUNT", col("id")), "n"], [fn("COALESCE", fn("SUM", col("total_amount")), 0), "amt"]], raw: true }),
      SubscriptionPayment.findOne({ attributes: [[fn("COALESCE", fn("SUM", col("amount")), 0), "amt"]], raw: true }).catch(() => null),
    ]);

    const toMap = (rows: any[], field = "n") => new Map(rows.map((r) => [String(r.m), Number(r[field] || 0)]));
    const salesAmt = toMap(salesByMonth as any[], "amt");
    const salesCnt = toMap(salesByMonth as any[]);
    const ordersCnt = toMap(ordersByMonth as any[]);
    const shopsCnt = toMap(shopsByMonth as any[]);
    const ownersCnt = toMap(ownersByMonth as any[]);
    const monthly = keys.map((m) => ({
      month: m,
      salesAmount: salesAmt.get(m) || 0,
      salesCount: salesCnt.get(m) || 0,
      orders: ordersCnt.get(m) || 0,
      newShops: shopsCnt.get(m) || 0,
      newOwners: ownersCnt.get(m) || 0,
    }));

    const shops = await shopNames((topShopsRaw as any[]).map((r) => Number(r.shop_id)));
    const topShops = (topShopsRaw as any[]).map((r) => ({
      shopId: Number(r.shop_id),
      name: shops.get(Number(r.shop_id))?.name || `Shop #${r.shop_id}`,
      code: shops.get(Number(r.shop_id))?.code || "",
      bills: Number(r.n || 0),
      amount: Number(r.amt || 0),
    }));

    // Active shops = shops with at least one bill in the last 30 days.
    const activeSince = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const activeRows = await Sale.findAll({ where: { invoice_date: { [Op.gte]: activeSince } }, attributes: ["shop_id"], group: ["shop_id"], raw: true });

    return res.json({
      success: true,
      data: {
        months,
        monthly,
        topShops,
        shopsByStatus: Object.fromEntries((shopStatus as any[]).map((s) => [s.status, Number(s.n)])),
        activeShops30d: (activeRows as any[]).length,
        totals: {
          salesAmount: Number((totalSales as any)?.amt || 0),
          salesCount: Number((totalSales as any)?.n || 0),
          subscriptionRevenue: Number((subPaid as any)?.amt || 0),
        },
      },
    });
  } catch (err) {
    return fail(res, err, "load analytics");
  }
}

/* ─────────────────────────── Platform Settings ─────────────────────────── */

/** GET /admin/settings */
export async function getAdminPlatformSettings(_req: Request, res: Response) {
  try {
    const settings = await getPlatformSettings();
    return res.json({
      success: true,
      data: {
        settings,
        system: {
          emailRelay: relayEnabled(),
          whatsappAppConfigured: Boolean(process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET),
          database: sequelize.getDialect(),
          nodeEnv: process.env.NODE_ENV || "development",
        },
      },
    });
  } catch (err) {
    return fail(res, err, "load platform settings");
  }
}

/** PUT /admin/settings */
export async function updateAdminPlatformSettings(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const patch: Partial<PlatformSettings> = {};
    const text = (k: keyof PlatformSettings, max: number) => {
      if (body[k] !== undefined) (patch as any)[k] = String(body[k] ?? "").trim().slice(0, max);
    };
    text("platform_name", 60);
    text("support_phone", 20);
    text("announcement", 500);
    if (body.support_email !== undefined) {
      const e = String(body.support_email || "").trim().toLowerCase();
      if (e && !EMAIL_RE.test(e)) return res.status(400).json({ success: false, message: "Enter a valid support email" });
      patch.support_email = e;
    }
    for (const k of ["allow_shop_signup", "auto_approve_shops"] as const) {
      if (body[k] !== undefined) patch[k] = body[k] === true;
    }
    if (patch.platform_name !== undefined && patch.platform_name.length < 2) return res.status(400).json({ success: false, message: "Platform name is too short" });
    const settings = await savePlatformSettings(patch, req.auth?.ownerId);
    await audit(req, "platform_settings_updated", "platform", null, "Platform settings", patch);
    return res.json({ success: true, message: "Settings saved", data: settings });
  } catch (err) {
    return fail(res, err, "save platform settings");
  }
}

/** PATCH /admin/me/password — the super admin changes their own password. */
export async function changeAdminPassword(req: Request, res: Response) {
  try {
    const current = String(req.body.currentPassword || "");
    const next = String(req.body.newPassword || "");
    if (next.length < 8) return res.status(400).json({ success: false, message: "New password must be at least 8 characters" });
    if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) return res.status(400).json({ success: false, message: "Use letters and numbers in the new password" });
    const me = await Owner.findByPk(req.auth?.ownerId || 0);
    if (!me || !me.is_super_admin) return res.status(403).json({ success: false, message: "Only the super admin can do this" });
    const ok = await bcrypt.compare(current, (me as any).password || "");
    if (!ok) return res.status(400).json({ success: false, message: "Current password is wrong" });
    await me.update({ password: await bcrypt.hash(next, 10) } as any);
    await audit(req, "super_admin_password_changed", "owner", me.id, me.email);
    return res.json({ success: true, message: "Password changed" });
  } catch (err) {
    return fail(res, err, "change the password");
  }
}

/* ─────────────────────────── Subscriptions & Billing ─────────────────────────── */

function planInput(body: any, partial: boolean) {
  const out: Record<string, any> = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name || "").trim();
    if (name.length < 2 || name.length > 100) return { error: "Plan name must be 2–100 characters" };
    out.name = name;
  }
  if (!partial || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 10_000_000) return { error: "Enter a valid price" };
    out.price = Math.round(price * 100) / 100;
  }
  if (!partial || body.billing_period !== undefined) {
    const p = String(body.billing_period || "monthly");
    if (!(BILLING_PERIODS as readonly string[]).includes(p)) return { error: "Billing period must be monthly, quarterly, yearly or lifetime" };
    out.billing_period = p;
  }
  if (body.description !== undefined) out.description = String(body.description || "").trim().slice(0, 1000) || null;
  if (body.features !== undefined) out.features = String(body.features || "").trim().slice(0, 2000) || null;
  if (body.is_active !== undefined) out.is_active = body.is_active === true;
  if (body.sort_order !== undefined) out.sort_order = Number(body.sort_order) || 0;
  return { data: out };
}

export const DEFAULT_STARTER_PLANS = [
  {
    name: "Starter",
    price: 299,
    billing_period: "monthly" as const,
    description: "Essential plan for a single shop",
    features: "1 shop\nPOS billing & receipts\nInventory & categories",
    is_active: true,
    sort_order: 1,
  },
  {
    name: "Growth",
    price: 799,
    billing_period: "quarterly" as const,
    description: "Best for growing retail & mobile stores",
    features: "1 shop\nOnline marketplace storefront\nCustomer ledger & reports",
    is_active: true,
    sort_order: 2,
  },
  {
    name: "Pro Annual",
    price: 2999,
    billing_period: "yearly" as const,
    description: "Full-year savings for active businesses",
    features: "Multiple shops\nBulk Excel import & export\nPriority support",
    is_active: true,
    sort_order: 3,
  },
];

export async function ensureDefaultSubscriptionPlans(): Promise<number> {
  const existingCount = await SubscriptionPlan.count();
  if (existingCount > 0) return 0;
  await SubscriptionPlan.bulkCreate(DEFAULT_STARTER_PLANS as any);
  return DEFAULT_STARTER_PLANS.length;
}

/** GET /admin/plans */
export async function getAdminPlans(_req: Request, res: Response) {
  try {
    const plans = await SubscriptionPlan.findAll({ order: [["sort_order", "ASC"], ["price", "ASC"]] });
    const counts = (await ShopSubscription.findAll({ where: { status: "active" }, attributes: ["plan_id", [fn("COUNT", col("id")), "n"]], group: ["plan_id"], raw: true })) as any[];
    const byPlan = new Map(counts.map((c) => [Number(c.plan_id), Number(c.n)]));
    return res.json({ success: true, data: plans.map((p) => ({ ...(p.toJSON() as any), price: Number(p.price), shops: byPlan.get(p.id) || 0 })) });
  } catch (err) {
    return fail(res, err, "load plans");
  }
}

/** POST /admin/plans/seed-defaults */
export async function seedAdminPlans(req: Request, res: Response) {
  try {
    const createdCount = await ensureDefaultSubscriptionPlans();
    if (createdCount > 0) {
      await audit(req, "plans_seeded", "plan", 0, "Starter plans", { createdCount });
    }
    const plans = await SubscriptionPlan.findAll({ order: [["sort_order", "ASC"], ["price", "ASC"]] });
    return res.status(createdCount > 0 ? 201 : 200).json({
      success: true,
      message: createdCount > 0 ? `Created ${createdCount} starter plans` : "Plans already exist",
      data: plans.map((p) => ({ ...(p.toJSON() as any), price: Number(p.price), shops: 0 })),
    });
  } catch (err) {
    return fail(res, err, "create starter plans");
  }
}

/** POST /admin/plans */
export async function createAdminPlan(req: Request, res: Response) {
  try {
    const parsed = planInput(req.body || {}, false);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
    const plan = await SubscriptionPlan.create(parsed.data as any);
    await audit(req, "plan_created", "plan", plan.id, plan.name, parsed.data!);
    return res.status(201).json({ success: true, message: "Plan created", data: plan });
  } catch (err) {
    return fail(res, err, "create the plan");
  }
}

/** PUT /admin/plans/:id */
export async function updateAdminPlan(req: Request, res: Response) {
  try {
    const id = idParam(req);
    const plan = id ? await SubscriptionPlan.findByPk(id) : null;
    if (!plan) return res.status(404).json({ success: false, message: "Plan not found" });
    const parsed = planInput(req.body || {}, true);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
    await plan.update(parsed.data as any);
    await audit(req, "plan_updated", "plan", plan.id, plan.name, parsed.data!);
    return res.json({ success: true, message: "Plan updated", data: plan });
  } catch (err) {
    return fail(res, err, "update the plan");
  }
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function addPeriod(start: string, period: BillingPeriod): string | null {
  if (period === "lifetime") return null;
  const d = new Date(`${start}T00:00:00Z`);
  const months = period === "monthly" ? 1 : period === "quarterly" ? 3 : 12;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function subState(s: any) {
  if (!s) return "none";
  if (s.status === "cancelled") return "cancelled";
  if (s.end_date && s.end_date < todayStr()) return "expired";
  if (s.end_date) {
    const days = (new Date(`${s.end_date}T00:00:00Z`).getTime() - new Date(`${todayStr()}T00:00:00Z`).getTime()) / 86400000;
    if (days <= 7) return "expiring";
  }
  return "active";
}

/** GET /admin/subscriptions — every shop with its current subscription and what it has paid. */
export async function getAdminSubscriptions(req: Request, res: Response) {
  try {
    const term = q(req).toLowerCase();
    const shops = await Shop.findAll({ attributes: ["id", "name", "code", "status", "owner_id"], order: [["name", "ASC"]] });
    const subs = await ShopSubscription.findAll({ order: [["id", "DESC"]] });
    const latest = new Map<number, ShopSubscription>();
    subs.forEach((s) => {
      if (!latest.has(s.shop_id)) latest.set(s.shop_id, s);
    });
    const paidRows = (await SubscriptionPayment.findAll({ attributes: ["shop_id", [fn("COALESCE", fn("SUM", col("amount")), 0), "amt"], [fn("MAX", col("paid_on")), "last"]], group: ["shop_id"], raw: true })) as any[];
    const paid = new Map(paidRows.map((p) => [Number(p.shop_id), { amount: Number(p.amt || 0), last: p.last || null }]));
    const owners = await ownerNames(shops.map((s) => s.owner_id));
    let data = shops.map((s) => {
      const sub = latest.get(s.id);
      return {
        shop: { id: s.id, name: s.name, code: s.code, status: s.status },
        owner: owners.get(s.owner_id) || null,
        subscription: sub ? { ...(sub.toJSON() as any), price: Number(sub.price) } : null,
        state: subState(sub),
        paid: paid.get(s.id) || { amount: 0, last: null },
      };
    });
    if (term) data = data.filter((d) => `${d.shop.name} ${d.shop.code} ${d.owner?.name || ""} ${d.owner?.email || ""}`.toLowerCase().includes(term));
    const summary = { active: 0, expiring: 0, expired: 0, none: 0, cancelled: 0 } as Record<string, number>;
    data.forEach((d) => (summary[d.state] = (summary[d.state] || 0) + 1));
    return res.json({ success: true, data, summary });
  } catch (err) {
    return fail(res, err, "load subscriptions");
  }
}

/** POST /admin/subscriptions — put a shop on a plan (replaces its current plan). */
export async function assignAdminSubscription(req: Request, res: Response) {
  try {
    const shopId = Number(req.body.shop_id) || 0;
    const planId = Number(req.body.plan_id) || 0;
    const shop = shopId ? await Shop.findByPk(shopId) : null;
    if (!shop) return res.status(404).json({ success: false, message: "Shop not found" });
    const plan = planId ? await SubscriptionPlan.findByPk(planId) : null;
    if (!plan) return res.status(404).json({ success: false, message: "Plan not found" });
    if (!plan.is_active) return res.status(400).json({ success: false, message: "This plan is switched off" });
    const start = String(req.body.start_date || todayStr()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || isNaN(new Date(`${start}T00:00:00Z`).getTime())) return res.status(400).json({ success: false, message: "Enter a valid start date" });
    let end: string | null = addPeriod(start, plan.billing_period as BillingPeriod);
    if (req.body.end_date) {
      const e = String(req.body.end_date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e) || e < start) return res.status(400).json({ success: false, message: "End date must be on or after the start date" });
      end = e;
    }

    const sub = await sequelize.transaction(async (t) => {
      await ShopSubscription.update({ status: "cancelled" }, { where: { shop_id: shop.id, status: "active" }, transaction: t });
      return ShopSubscription.create(
        {
          shop_id: shop.id,
          owner_id: shop.owner_id,
          plan_id: plan.id,
          plan_name: plan.name,
          price: Number(plan.price),
          billing_period: plan.billing_period as BillingPeriod,
          start_date: start,
          end_date: end,
          status: "active",
          notes: req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null,
          created_by: req.auth?.ownerId || null,
        },
        { transaction: t }
      );
    });
    await audit(req, "subscription_assigned", "shop", shop.id, shop.name, { plan: plan.name, start, end });
    return res.status(201).json({ success: true, message: `${shop.name} is now on ${plan.name}`, data: sub });
  } catch (err) {
    return fail(res, err, "assign the plan");
  }
}

/** PATCH /admin/subscriptions/:id/cancel */
export async function cancelAdminSubscription(req: Request, res: Response) {
  try {
    const id = idParam(req);
    const sub = id ? await ShopSubscription.findByPk(id) : null;
    if (!sub) return res.status(404).json({ success: false, message: "Subscription not found" });
    if (sub.status === "cancelled") return res.status(400).json({ success: false, message: "Already cancelled" });
    await sub.update({ status: "cancelled" });
    await audit(req, "subscription_cancelled", "shop", sub.shop_id, sub.plan_name);
    return res.json({ success: true, message: "Subscription cancelled" });
  } catch (err) {
    return fail(res, err, "cancel the subscription");
  }
}

/** GET /admin/subscription-payments */
export async function getAdminSubscriptionPayments(req: Request, res: Response) {
  try {
    const { page, limit, offset } = paging(req);
    const where: any = {};
    if (req.query.shopId) where.shop_id = Number(req.query.shopId) || 0;
    const [{ rows, count }, sum] = await Promise.all([
      SubscriptionPayment.findAndCountAll({ where, order: [["paid_on", "DESC"], ["id", "DESC"]], limit, offset }),
      SubscriptionPayment.findOne({ where, attributes: [[fn("COALESCE", fn("SUM", col("amount")), 0), "amt"]], raw: true }),
    ]);
    const shops = await shopNames(rows.map((r) => r.shop_id));
    const data = rows.map((r) => ({ ...(r.toJSON() as any), amount: Number(r.amount), shop: shops.get(r.shop_id) || null }));
    return res.json({ success: true, data, pagination: { page, limit, total: count }, total: Number((sum as any)?.amt || 0) });
  } catch (err) {
    return fail(res, err, "load payments");
  }
}

const PAY_METHODS = ["upi", "bank_transfer", "cash", "card", "cheque", "other"];

/** POST /admin/subscription-payments — record money a shop paid for its plan. */
export async function recordAdminSubscriptionPayment(req: Request, res: Response) {
  try {
    const shopId = Number(req.body.shop_id) || 0;
    const shop = shopId ? await Shop.findByPk(shopId) : null;
    if (!shop) return res.status(404).json({ success: false, message: "Shop not found" });
    const amount = Math.round(Number(req.body.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return res.status(400).json({ success: false, message: "Enter a valid amount" });
    const method = String(req.body.method || "upi");
    if (!PAY_METHODS.includes(method)) return res.status(400).json({ success: false, message: "Unknown payment method" });
    const paidOn = String(req.body.paid_on || todayStr()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > todayStr()) return res.status(400).json({ success: false, message: "Payment date can't be in the future" });
    const current = await ShopSubscription.findOne({ where: { shop_id: shop.id, status: "active" }, order: [["id", "DESC"]] });
    const payment = await SubscriptionPayment.create({
      subscription_id: current?.id || null,
      shop_id: shop.id,
      owner_id: shop.owner_id,
      amount,
      method,
      reference: req.body.reference ? String(req.body.reference).trim().slice(0, 120) : null,
      paid_on: paidOn,
      notes: req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null,
      recorded_by: req.auth?.ownerId || null,
    });
    await audit(req, "subscription_payment_recorded", "shop", shop.id, shop.name, { amount, method, paidOn });
    return res.status(201).json({ success: true, message: "Payment recorded", data: payment });
  } catch (err) {
    return fail(res, err, "record the payment");
  }
}

export const _test = { addPeriod, subState, DEFAULT_PLATFORM_SETTINGS };

/**
 * Super admin platform features: users, products, transactions, menu management,
 * complaints, analytics, platform settings and subscriptions.
 * Isolated: in-memory SQLite, throwaway fixtures, real HTTP. Never touches the configured DB.
 *   npm run test:admin-platform
 */
process.env.TEST_DIALECT = "sqlite";
process.env.DB_STORAGE = ":memory:";
import path from "path";
import bcrypt from "bcryptjs";

const API = process.argv[2] || path.join(__dirname, "..", "src");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Op } = require("sequelize");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const operatorsMixin = require("sequelize/lib/dialects/abstract/query-generator/operators");
operatorsMixin.OperatorMap[Op.iLike] = "LIKE";
operatorsMixin.OperatorMap[Op.notILike] = "NOT LIKE";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const models = require(`${API}/models`);
const app = require(`${API}/app`).default;
const { sequelize, Owner, Shop, Employee, Customer, CustomerAccount, Product, Sale, Order, PlatformAuditLog } = models;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { CustomerSupportTicket } = require(`${API}/models/CustomerSupportTicket`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setAdminBlockColumnReady, setVisibilityColumnReady } = require(`${API}/utils/productVisibility`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { clearPlatformSettingsCache } = require(`${API}/utils/platformSettings`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jwtUtils = require(`${API}/utils/jwt`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { _test } = require(`${API}/controllers/adminPlatformController`);

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra?: any) => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : "");
  }
};

async function main() {
  await sequelize.sync({ force: true });
  setVisibilityColumnReady(true);
  setAdminBlockColumnReady(true);

  const superAdmin = await Owner.create({ name: "Super Admin", email: "sa@test.local", password: await bcrypt.hash("OldPass123", 10), is_super_admin: true });
  const ownerA = await Owner.create({ name: "Asha", email: "asha@test.local", password: "x", phone: "9000000001" });
  const ownerB = await Owner.create({ name: "Bilal", email: "bilal@test.local", password: "x" });
  const shopA = await Shop.create({ owner_id: ownerA.id, name: "Asha Stores", code: "ASHA", status: "active" });
  const shopB = await Shop.create({ owner_id: ownerB.id, name: "Bilal Mart", code: "BILAL", status: "active" });
  const emp = await Employee.create({ owner_id: ownerA.id, name: "Ravi Staff", email: "ravi@test.local", password: "x", status: "active" });
  const cust = await Customer.create({ owner_id: ownerA.id, shop_id: shopA.id, name: "Kiran", phone: "9111111111" });
  const acc = await CustomerAccount.create({ customer_id: cust.id, shop_id: shopA.id, owner_id: ownerA.id, phone: "9111111111", status: "active" });
  const prod = await Product.create({ owner_id: ownerA.id, name: "USB Cable", sku: "USB-1", selling_price: 100, mrp: 120, status: "active", visibility: "both" });
  const now = new Date();
  await Sale.create({ owner_id: ownerA.id, shop_id: shopA.id, customer_id: cust.id, invoice_number: "INV-1", invoice_date: now, subtotal: 500, total_amount: 500, payment_method: "cash", actor_type: "owner", actor_id: ownerA.id } as any).catch((e: any) => console.log("sale fixture:", e.message));
  await Order.create({ owner_id: ownerA.id, shop_id: shopA.id, customer_id: cust.id, order_number: "ORD-1", order_date: now, total_amount: 300 } as any).catch((e: any) => console.log("order fixture:", e.message));
  const ticket = await CustomerSupportTicket.create({ ticket_number: "TKT-1", shop_id: shopA.id, customer_id: cust.id, customer_name: "Kiran", subject: "Wrong item", message: "Got the wrong cable", category: "order", priority: "medium", status: "open", messages: [{ sender: "customer", text: "Got the wrong cable" }] } as any);

  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  const superToken = jwtUtils.signAccessToken({ ownerId: superAdmin.id, isOwner: true, isSuperAdmin: true, shopId: null, roleId: null });
  const ownerToken = jwtUtils.signAccessToken({ ownerId: ownerA.id, isOwner: true, isSuperAdmin: false, shopId: shopA.id, roleId: null });
  const call = async (method: string, url: string, body?: any, token = superToken) => {
    const r = await fetch(`${base}${url}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    let j: any = null;
    try {
      j = await r.json();
    } catch {}
    return { s: r.status, j };
  };

  console.log("Access");
  check("shop owner can't open admin users", (await call("GET", "/admin/users?type=staff", undefined, ownerToken)).s === 403);

  console.log("Users");
  let r = await call("PUT", `/admin/owners/${ownerA.id}`, { name: "Asha Verma", phone: "9000000009" });
  check("owner name and phone edited", r.s === 200 && r.j.data.name === "Asha Verma" && r.j.data.phone === "9000000009", r);
  check("owner response has no password", r.j?.data && !("password" in r.j.data));
  r = await call("PUT", `/admin/owners/${ownerA.id}`, { email: "bilal@test.local" });
  check("email already used by another owner is refused", r.s === 409, r);
  r = await call("PUT", `/admin/owners/${superAdmin.id}`, { name: "Hacker" });
  check("super admin can't be edited as an owner", r.s === 404, r);
  r = await call("GET", `/admin/owners/${ownerA.id}/shops`);
  check("owner's shops listed", r.s === 200 && r.j.data.length === 1 && r.j.data[0].code === "ASHA", r);
  r = await call("GET", "/admin/users?type=staff&q=ravi");
  check("staff search finds staff with owner name", r.s === 200 && r.j.data.length === 1 && r.j.data[0].owner?.name === "Asha Verma" && !("password" in r.j.data[0]), r);
  r = await call("PATCH", `/admin/users/staff/${emp.id}/status`, { status: "inactive" });
  check("staff login blocked", r.s === 200 && (await Employee.findByPk(emp.id)).status === "inactive", r);
  r = await call("GET", "/admin/users?type=customers&q=Kiran");
  check("customer accounts listed with name and shop", r.s === 200 && r.j.data[0]?.name === "Kiran" && r.j.data[0]?.shop?.code === "ASHA" && !("password_hash" in r.j.data[0]), r);
  r = await call("PATCH", `/admin/users/customers/${acc.id}/status`, { status: "disabled" });
  check("customer account blocked", r.s === 200 && (await CustomerAccount.findByPk(acc.id)).status === "disabled", r);
  r = await call("PATCH", `/admin/users/customers/${acc.id}/status`, { status: "deleted" });
  check("unknown status refused", r.s === 400, r);

  console.log("Products");
  r = await call("GET", "/admin/products?q=usb");
  check("products listed with owner", r.s === 200 && r.j.data[0]?.owner?.name === "Asha Verma", r);
  r = await call("PATCH", `/admin/products/${prod.id}/block`, { blocked: true });
  check("blocking needs a reason", r.s === 400, r);
  r = await call("PATCH", `/admin/products/${prod.id}/block`, { blocked: true, reason: "Fake brand" });
  check("product blocked", r.s === 200 && (await Product.findByPk(prod.id)).admin_blocked === true, r);
  const { marketplaceVisibleWhere } = require(`${API}/utils/productVisibility`);
  const visible = await Product.count({ where: { id: prod.id, ...marketplaceVisibleWhere() } });
  check("blocked product is hidden from the marketplace", visible === 0, visible);
  await call("PATCH", `/admin/products/${prod.id}/block`, { blocked: false });
  check("unblocked product is visible again", (await Product.count({ where: { id: prod.id, ...marketplaceVisibleWhere() } })) === 1);

  console.log("Orders & Transactions");
  r = await call("GET", "/admin/transactions?type=sales");
  check("sales listed with shop and total", r.s === 200 && r.j.data[0]?.shop?.code === "ASHA" && r.j.totals.amount === 500, r);
  r = await call("GET", "/admin/transactions?type=orders");
  check("orders listed", r.s === 200 && r.j.data[0]?.number === "ORD-1", r);
  r = await call("GET", "/admin/transactions?type=payments");
  check("payments list works", r.s === 200 && Array.isArray(r.j.data), r);
  r = await call("GET", "/admin/transactions?type=stuff");
  check("unknown type refused", r.s === 400, r);

  console.log("Menu Management");
  r = await call("PUT", `/admin/menus/shops/${shopA.id}`, { locked: ["billing", "not_a_menu"] });
  check("menu switched off for one shop (unknown codes dropped)", r.s === 200 && JSON.stringify(r.j.data.shops[String(shopA.id)]) === '["billing"]', r);
  clearPlatformSettingsCache();
  r = await call("GET", "/auth/me", undefined, ownerToken);
  check("owner sees the menu as locked", r.s === 200 && r.j.data.lockedModules.includes("billing") && r.j.data.permissions.billing.can_view === false, r?.j?.data?.lockedModules);
  r = await call("GET", "/sales", undefined, ownerToken);
  check("other menus still work for the owner", r.s === 200, r.s);
  r = await call("GET", "/sales/register/summary", undefined, ownerToken);
  check("locked menu's API is refused for the owner", r.s === 403 && r.j.code === "MENU_DISABLED_BY_PLATFORM", r);
  r = await call("PUT", "/admin/menus", { locked: ["orders"] });
  check("menu switched off for all shops", r.s === 200 && r.j.data.global.includes("orders"), r);
  r = await call("GET", "/orders", undefined, ownerToken);
  check("all-shops lock applies to the owner", r.s === 403, r.s);
  await call("PUT", "/admin/menus", { locked: [] });
  await call("PUT", `/admin/menus/shops/${shopA.id}`, { locked: [] });
  r = await call("GET", "/orders", undefined, ownerToken);
  check("menus come back when switched on", r.s === 200, r.s);
  r = await call("GET", "/admin/menus");
  check("menu list has every lockable menu", r.s === 200 && r.j.data.menus.length >= 8 && r.j.data.shops.length === 2, r);

  console.log("Support & Complaints");
  r = await call("GET", "/admin/tickets");
  check("complaints listed with shop and counts", r.s === 200 && r.j.data[0]?.shop?.code === "ASHA" && r.j.counts.open === 1, r);
  r = await call("PATCH", `/admin/tickets/${ticket.id}`, { reply: "We have asked the shop to replace it." });
  const t1 = await CustomerSupportTicket.findByPk(ticket.id);
  check("reply saved and complaint moves to in progress", r.s === 200 && t1.status === "in_progress" && (t1.messages as any[]).length === 2, t1?.toJSON());
  r = await call("PATCH", `/admin/tickets/${ticket.id}`, { status: "resolved" });
  check("complaint resolved with time", r.s === 200 && (await CustomerSupportTicket.findByPk(ticket.id)).resolved_at != null, r);
  r = await call("PATCH", `/admin/tickets/${ticket.id}`, {});
  check("empty update refused", r.s === 400, r);

  console.log("Reports & Analytics");
  r = await call("GET", "/admin/analytics?months=6");
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const cur = r.j?.data?.monthly?.find((m: any) => m.month === thisMonth);
  check("6 months returned", r.s === 200 && r.j.data.monthly.length === 6, r);
  check("this month's sales counted", cur?.salesAmount === 500 && cur?.salesCount === 1 && cur?.orders === 1, cur);
  check("top shops ranked", r.j?.data?.topShops?.[0]?.code === "ASHA", r.j?.data?.topShops);
  check("active shops counted", r.j?.data?.activeShops30d === 1, r.j?.data);

  console.log("Platform Settings");
  r = await call("GET", "/admin/settings");
  check("settings have defaults and system status", r.s === 200 && r.j.data.settings.allow_shop_signup === true && "emailRelay" in r.j.data.system, r);
  r = await call("PUT", "/admin/settings", { support_email: "not-an-email" });
  check("bad support email refused", r.s === 400, r);
  r = await call("PUT", "/admin/settings", { allow_shop_signup: false, announcement: "Maintenance on Sunday" });
  check("settings saved", r.s === 200 && r.j.data.allow_shop_signup === false, r);
  r = await call("POST", "/auth/register", { name: "New Owner", email: "new@test.local", password: "Password123!" }, "");
  check("sign-up closed when switched off", r.s === 403, r);
  r = await call("GET", "/auth/me", undefined, ownerToken);
  check("owners get the announcement", r.j?.data?.platformAnnouncement === "Maintenance on Sunday", r.j?.data?.platformAnnouncement);
  await call("PUT", "/admin/settings", { allow_shop_signup: true, auto_approve_shops: true, announcement: "" });
  r = await call("POST", "/auth/register", { name: "New Owner", email: "new@test.local", password: "Password123!" }, "");
  const newShop = await Shop.findOne({ where: { email: "new@test.local" } });
  check("auto-approve makes the new shop active", r.s === 201 && newShop?.status === "active", { s: r.s, status: newShop?.status });
  r = await call("PATCH", "/admin/me/password", { currentPassword: "wrong", newPassword: "NewPass123" });
  check("wrong current password refused", r.s === 400, r);
  r = await call("PATCH", "/admin/me/password", { currentPassword: "OldPass123", newPassword: "short" });
  check("weak new password refused", r.s === 400, r);
  r = await call("PATCH", "/admin/me/password", { currentPassword: "OldPass123", newPassword: "NewPass123" });
  const sa = await Owner.findByPk(superAdmin.id);
  check("super admin password changed", r.s === 200 && (await bcrypt.compare("NewPass123", sa.password)), r);

  console.log("Subscriptions & Billing");
  check("monthly period ends a day before the same date next month", _test.addPeriod("2026-01-15", "monthly") === "2026-02-14");
  check("month-end start date is handled", _test.addPeriod("2026-01-31", "monthly") === "2026-02-27");
  check("yearly period", _test.addPeriod("2026-03-01", "yearly") === "2027-02-28");
  check("lifetime has no end", _test.addPeriod("2026-03-01", "lifetime") === null);
  r = await call("POST", "/admin/plans/seed-defaults");
  check("starter plans seeded when none exist", r.s === 201 && Array.isArray(r.j?.data) && r.j.data.length === 3, r);
  r = await call("POST", "/admin/plans/seed-defaults");
  check("seed-defaults is idempotent when plans already exist", r.s === 200 && r.j?.data?.length === 3, r);
  r = await call("POST", "/admin/plans", { name: "Basic", price: 299, billing_period: "monthly", features: "1 shop\nPOS billing" });
  const basic = r.j?.data;
  check("plan created", r.s === 201 && basic?.name === "Basic", r);
  r = await call("POST", "/admin/plans", { name: "X", price: -5, billing_period: "weekly" });
  check("bad plan refused", r.s === 400, r);
  r = await call("POST", "/admin/plans", { name: "Pro", price: 2999, billing_period: "yearly" });
  const pro = r.j?.data;
  r = await call("POST", "/admin/subscriptions", { shop_id: shopA.id, plan_id: basic.id, start_date: "2026-01-15" });
  check("shop put on a plan with computed end date", r.s === 201 && r.j.data.end_date === "2026-02-14" && r.j.data.plan_name === "Basic", r);
  r = await call("GET", "/admin/subscriptions");
  const rowA = r.j?.data?.find((d: any) => d.shop.id === shopA.id);
  check("old subscription shows as expired", rowA?.state === "expired", rowA);
  r = await call("POST", "/admin/subscriptions", { shop_id: shopA.id, plan_id: pro.id });
  check("switching plan works", r.s === 201, r);
  const ShopSubscription = require(`${API}/models/Platform`).ShopSubscription;
  check("only one active subscription per shop", (await ShopSubscription.count({ where: { shop_id: shopA.id, status: "active" } })) === 1);
  r = await call("GET", "/admin/subscriptions");
  check("new plan is active", r.j.data.find((d: any) => d.shop.id === shopA.id)?.state === "active" && r.j.summary.none >= 1, r.j.summary);
  r = await call("POST", "/admin/subscription-payments", { shop_id: shopA.id, amount: 2999, method: "upi", reference: "UPI123" });
  check("payment recorded", r.s === 201, r);
  r = await call("POST", "/admin/subscription-payments", { shop_id: shopA.id, amount: 0, method: "upi" });
  check("zero payment refused", r.s === 400, r);
  r = await call("POST", "/admin/subscription-payments", { shop_id: shopA.id, amount: 10, method: "upi", paid_on: "2999-01-01" });
  check("future payment date refused", r.s === 400, r);
  r = await call("GET", "/admin/subscription-payments");
  check("payments listed with total", r.s === 200 && r.j.total === 2999 && r.j.data[0].shop.code === "ASHA", r);
  r = await call("GET", "/admin/plans");
  check("plan shows how many shops use it", r.j.data.find((p: any) => p.id === pro.id)?.shops === 1, r.j.data);
  const subId = (await ShopSubscription.findOne({ where: { shop_id: shopA.id, status: "active" } })).id;
  r = await call("PATCH", `/admin/subscriptions/${subId}/cancel`);
  check("subscription cancelled", r.s === 200, r);
  r = await call("GET", "/admin/analytics");
  check("analytics shows subscription revenue", r.j?.data?.totals?.subscriptionRevenue === 2999, r.j?.data?.totals);

  console.log("Master Categories & Subcategories");
  r = await call("POST", "/admin/categories", { name: "Accessories", alias: "ACC" });
  const masterCat = r.j?.data;
  check("master category created", r.s === 201 && masterCat?.name === "Accessories", r);
  r = await call("POST", `/admin/categories/${masterCat.id}/subcategories`, { name: "Tempered Glass" });
  const masterSub = r.j?.data;
  check("master subcategory created", r.s === 201 && masterSub?.name === "Tempered Glass", r);
  r = await call("POST", `/admin/categories/${masterCat.id}/subcategories`, { name: "tempered glass" });
  check("duplicate master subcategory rejected with 409", r.s === 409, r);
  r = await call("PUT", `/admin/subcategories/${masterSub.id}`, { name: "9H Tempered Glass", status: "inactive" });
  check("master subcategory updated", r.s === 200 && r.j?.data?.name === "9H Tempered Glass" && r.j?.data?.status === "inactive", r);
  r = await call("GET", "/admin/categories");
  const fetchedMaster = r.j?.data?.find((c: any) => c.id === masterCat.id);
  check("admin categories includes subcategories", fetchedMaster?.subcategories?.some((s: any) => s.id === masterSub.id), fetchedMaster);
  r = await call("DELETE", `/admin/subcategories/${masterSub.id}`);
  check("master subcategory deleted", r.s === 200, r);

  console.log("Audit");
  const logs = await PlatformAuditLog.count();
  check("admin actions are written to the audit log", logs >= 15, logs);

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

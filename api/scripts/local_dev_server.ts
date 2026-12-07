/**
 * Local test server for hands-on app/web testing — never touches live data.
 *
 *   npx ts-node-dev --transpile-only scripts/local_dev_server.ts [dbFile]
 *
 * Uses a SQLite file, listens on :4000, and (first run only) signs up a test
 * owner + shop and a test customer through the real API, then adds a few
 * products with stock. The accounts below are local test values only.
 */
import path from "path";

const dbFile = process.argv[2] || path.join(__dirname, "..", ".local-test.sqlite");
process.env.TEST_DIALECT = "sqlite";
process.env.DB_STORAGE = dbFile;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "local-test-access-secret-0123456789abcdef"; // 32+ chars, or jwt.ts picks a random one per run and every restart signs everyone out
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "local-test-refresh-secret-0123456789abcdef";

export const TEST_OWNER = { name: "Test Owner", email: "owner@nsyu.test", password: "Owner@12345", shopName: "Test Mobile Shop", phone: "9000000001" };
export const TEST_CUSTOMER = { name: "Test Customer", phone: "9000000002", email: "customer@nsyu.test", password: "Customer@12345" };
export const TEST_SUPER_ADMIN = { name: "Test Super Admin", email: "admin@nsyu.test", password: "Admin@12345" };

// eslint-disable-next-line @typescript-eslint/no-var-requires
const models = require("../src/models");
const app = require("../src/app").default;

const PORT = Number(process.env.PORT || 4000);

async function main() {
  const { sequelize, Owner, Shop } = models;
  await sequelize.sync();
  await sequelize.query(`CREATE TABLE IF NOT EXISTS reference_counters (
    id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, scope VARCHAR(80) NOT NULL,
    last_number INTEGER NOT NULL DEFAULT 0, created_at DATETIME, updated_at DATETIME, UNIQUE(owner_id, scope));`);

  await new Promise<void>((resolve) => app.listen(PORT, "0.0.0.0", () => resolve()));
  const base = `http://127.0.0.1:${PORT}/api`;
  const call = async (method: string, p: string, body?: any, tok?: string) => {
    const headers: any = { "Content-Type": "application/json" };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, json: ct.includes("json") ? ((await r.json()) as any) : null };
  };

  if (!(await Owner.findOne({ where: { email: TEST_OWNER.email } }))) {
    const reg = await call("POST", "/auth/register", TEST_OWNER);
    if (reg.status !== 201) throw new Error("owner sign-up failed: " + JSON.stringify(reg.json));
    await Shop.update({ status: "active" }, { where: {} });
    const login = await call("POST", "/auth/login", { email: TEST_OWNER.email, password: TEST_OWNER.password });
    const tok = login.json?.data?.accessToken || login.json?.accessToken || login.json?.data?.token;
    if (!tok) throw new Error("owner login failed: " + JSON.stringify(login.json));

    const products = [
      { name: "Fast Charger 20W", sku: "CHG-20W", selling_price: 499, purchase_price: 320, mrp: 499, stock: 25 },
      { name: "Type-C Cable 1m", sku: "CBL-C1", selling_price: 199, purchase_price: 90, mrp: 199, stock: 60 },
      { name: "Bluetooth Neckband", sku: "NB-01", selling_price: 1299, purchase_price: 850, mrp: 1299, stock: 4 },
      { name: "Earphones Wired", sku: "EAR-W1", selling_price: 299, purchase_price: 150, mrp: 299, stock: 0 },
    ];
    for (const p of products) {
      const r = await call("POST", "/products", p, tok);
      if (r.status === 201 && p.stock > 0) {
        await call("POST", "/inventory/movement", { productId: r.json.data.id, type: "adjustment", quantity: p.stock, notes: "Opening stock" }, tok);
      }
    }
    const shop = await Shop.findOne({ order: [["id", "ASC"]] });
    const cust = await call("POST", "/customer-portal/auth/register", { ...TEST_CUSTOMER, shopCode: shop.code });
    if (cust.status >= 300) console.log("customer sign-up:", cust.status, JSON.stringify(cust.json));
    console.log(`Seeded test shop ${shop.name} (code ${shop.code}).`);
  }
  // Local test super admin (for approving test seller applications).
  if (!(await Owner.findOne({ where: { email: TEST_SUPER_ADMIN.email } }))) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const bcrypt = require("bcryptjs");
    await Owner.create({
      name: TEST_SUPER_ADMIN.name,
      email: TEST_SUPER_ADMIN.email,
      password: await bcrypt.hash(TEST_SUPER_ADMIN.password, 10),
      is_super_admin: true,
      role: "super_admin",
    });
    console.log("Seeded local test super admin.");
  }
  console.log(`LOCAL_API_READY http://localhost:${PORT}/api  db=${dbFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

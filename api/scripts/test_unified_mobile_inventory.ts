/**
 * End-to-End & Integration Test Suite for Unified Mobile Shop Inventory Management
 * Covers all 20 mandatory test cases + Mobile Model Compatibility + Box Management + Purchases + Sales + RBAC + DB Integrity.
 */
process.env.TEST_DIALECT = "sqlite";
process.env.DB_STORAGE = ":memory:";
process.env.JWT_ACCESS_SECRET = "test-mobile-inventory-access-secret-0123456789";
process.env.JWT_REFRESH_SECRET = "test-mobile-inventory-refresh-secret-0123456789";

import xlsx from "xlsx";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const models = require("../src/models");
const app = require("../src/app").default;
const { signAccessToken } = require("../src/utils/jwt");
const { seedOwnerDefaults } = require("../src/utils/seed");
const { ensureDefaultMobileCategories } = require("../src/utils/mobileInventoryConfig");

let passed = 0;
let failed = 0;

function check(label: string, cond: any, detail?: any) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${label}`, detail !== undefined ? detail : "");
  }
}

function buildXlsxBuffer(headers: string[], rows: any[][]): Buffer {
  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet([headers, ...rows]);
  xlsx.utils.book_append_sheet(wb, ws, "Products");
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function buildCsvBuffer(headers: string[], rows: any[][]): Buffer {
  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet([headers, ...rows]);
  return Buffer.from(xlsx.utils.sheet_to_csv(ws), "utf-8");
}

async function run() {
  const {
    sequelize,
    Owner,
    Shop,
    Customer,
    Supplier,
    Role,
    Employee,
    UserRole,
    Category,
    Product,
    ProductStock,
    ProductBoxStock,
    InventoryTransaction,
    MobileModel,
    ProductImportHistory,
  } = models;

  await sequelize.sync();
  await sequelize.query(`CREATE TABLE IF NOT EXISTS reference_counters (
    id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, scope VARCHAR(80) NOT NULL,
    last_number INTEGER NOT NULL DEFAULT 0, created_at DATETIME, updated_at DATETIME, UNIQUE(owner_id, scope));`);

  const owner = await Owner.create({ name: "Mobile Owner", email: "mob@test.local", password: "x" });
  const shop = await Shop.create({
    owner_id: owner.id,
    name: "Main Mobile Hub",
    code: "MMH",
    status: "active",
    settings: { allowNegativeStock: false },
  });
  await seedOwnerDefaults(owner.id);
  await ensureDefaultMobileCategories(owner.id);

  const cust = await Customer.create({ owner_id: owner.id, name: "Walkin Customer", phone: "9998887771" });
  const sup = await Supplier.create({ owner_id: owner.id, name: "Metro Mobile Distributors", phone: "9998887772" });

  // Staff: Sales Staff (no product edit/import) vs Inventory Staff (can create/edit products)
  const salesRole = await Role.findOne({ where: { owner_id: owner.id, name: "Sales Staff" } });
  const salesEmp = await Employee.create({ owner_id: owner.id, name: "Counter Sales", email: "sales@test.local", password: "x", status: "active" });
  await UserRole.create({ user_type: "employee", user_id: salesEmp.id, shop_id: shop.id, role_id: salesRole.id, is_active: true });

  // Custom role with products:create=true, products:edit=false
  const importOnlyRole = await Role.create({ owner_id: owner.id, name: "Catalog Adder", is_system: false });
  const { RolePermission } = models;
  await RolePermission.create({ role_id: importOnlyRole.id, module: "products", can_view: true, can_create: true, can_edit: false, can_delete: false });
  const importOnlyEmp = await Employee.create({ owner_id: owner.id, name: "Adder Staff", email: "adder@test.local", password: "x", status: "active" });
  await UserRole.create({ user_type: "employee", user_id: importOnlyEmp.id, shop_id: shop.id, role_id: importOnlyRole.id, is_active: true });

  const tokOwner = signAccessToken({ ownerId: owner.id, isOwner: true, shopId: shop.id });
  const tokAdder = signAccessToken({ ownerId: owner.id, isOwner: false, employeeId: importOnlyEmp.id, shopId: shop.id, roleId: importOnlyRole.id });

  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;

  async function callJson(method: string, path: string, tok: string, body?: any, headers: Record<string, string> = {}) {
    const r = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}`, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, json, text, buf: Buffer.from(text) };
  }

  async function callFile(path: string, tok: string, fileBuf: Buffer, filename: string, fields: Record<string, string> = {}) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(fileBuf)]), filename);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const r = await fetch(base + path, {
      method: "POST",
      headers: { Authorization: `Bearer ${tok}` },
      body: form,
    });
    const text = await r.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, json, text };
  }

  try {
    console.log("\n=== 1. Categories & Mobile Model Master ===");
    const catList = await callJson("GET", "/categories", tokOwner);
    check("11 default mobile categories seeded", catList.status === 200 && catList.json.data.length === 11, catList.json?.data?.length);

    // Create inactive category for validation test
    const inactCat = await callJson("POST", "/categories", tokOwner, { name: "Discontinued Gear", status: "inactive" });
    check("Admin can create inactive category", inactCat.status === 201);

    // Seed Mobile Models
    for (const m of [
      { brand: "Apple", name: "iPhone 15" },
      { brand: "Apple", name: "iPhone 15 Plus" },
      { brand: "Apple", name: "iPhone 16" },
      { brand: "Samsung", name: "Samsung Galaxy S24" },
    ]) {
      const r = await callJson("POST", "/inventory/mobile-models", tokOwner, m);
      check(`Created Mobile Model ${m.name}`, r.status === 201);
    }

    console.log("\n=== 2. Templates Download ===");
    const tplXlsx = await fetch(base + "/products/import/template?format=xlsx", { headers: { Authorization: `Bearer ${tokOwner}` } });
    const tplBuf = Buffer.from(await tplXlsx.arrayBuffer());
    const wbTpl = xlsx.read(tplBuf, { type: "buffer" });
    check("Excel template downloads with Products + Instructions sheets", tplXlsx.status === 200 && wbTpl.SheetNames.includes("Products") && wbTpl.SheetNames.includes("Instructions"), wbTpl.SheetNames);

    const tplCsv = await fetch(base + "/products/import/template?format=csv", { headers: { Authorization: `Bearer ${tokOwner}` } });
    check("CSV template downloads cleanly", tplCsv.status === 200 && (await tplCsv.text()).includes("Tempered Glass"));

    console.log("\n=== 3. Test Cases 1-3: Valid Excel, Valid CSV, Mixed Categories + Custom Column Mapping ===");
    // Custom headings (Product_Name, Purchase_Rate, Qty) to verify Column Mapping!
    const customHeaders = ["Product_Name", "SKU", "Category", "Brand", "Model", "Compatible Models", "Purchase_Rate", "Selling Price", "Qty", "Box Number", "Rack Number", "Status"];
    const validExcelBuf = buildXlsxBuffer(customHeaders, [
      ["iPhone 15 128GB", "MOB-15", "Mobile Phones", "Apple", "iPhone 15", "", 60000, 72000, 5, "B-MOB", "R1", "Active"],
      ["iPhone 15 Tempered Glass", "TG-001", "Tempered Glass", "Spigen", "", "iPhone 15, iPhone 15 Plus, iPhone 16", 30, 150, 50, "B-TG-1", "R2", "Active"],
      ["Samsung S24 Folder", "FL-001", "Folder / Back Cover", "Ringke", "", "Samsung Galaxy S24", 100, 350, 20, "B-FL-1", "R2", "Active"],
      ["20W PD Charger", "CH-001", "Charger", "Anker", "Nano 20W", "", 300, 699, 15, "B-CH-1", "R3", "Active"],
    ]);

    const inspectRes = await callFile("/products/import/inspect", tokOwner, validExcelBuf, "mixed_catalog.xlsx");
    check("Inspect detects custom columns (Product_Name->name, Purchase_Rate->purchase_price, Qty->opening_stock)",
      inspectRes.status === 200 &&
      inspectRes.json.data.autoMapping["Product_Name"] === "name" &&
      inspectRes.json.data.autoMapping["Purchase_Rate"] === "purchase_price" &&
      inspectRes.json.data.autoMapping["Qty"] === "opening_stock",
      inspectRes.json?.data?.autoMapping
    );

    const valExcel = await callFile("/products/import/validate", tokOwner, validExcelBuf, "mixed_catalog.xlsx", {
      columnMapping: JSON.stringify(inspectRes.json.data.autoMapping),
      importMode: "create_only",
    });
    check("TC1 & TC3: Valid mixed-category Excel passes validation (4/4 valid)", valExcel.status === 200 && valExcel.json.data.summary.validRows === 4 && valExcel.json.data.summary.invalidRows === 0, valExcel.json?.data?.summary);

    const commitExcel = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "mixed_catalog.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      clientRequestId: "e2e-excel-1",
      preview: valExcel.json.data,
    });
    check("TC14: Excel import commits 4 products and 4 opening stock ledger entries",
      commitExcel.status === 200 && commitExcel.json.data.inserted === 4 && commitExcel.json.data.openingStockEntries === 4,
      commitExcel.json?.data
    );
    // Double submit idempotency
    const commitDup = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "mixed_catalog.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      clientRequestId: "e2e-excel-1",
      preview: valExcel.json.data,
    });
    check("Idempotent import commit prevents duplicate execution", commitDup.json?.data?.idempotent === true);

    // TC2: Valid CSV import
    const csvBuf = buildCsvBuffer(
      ["Product Name", "SKU", "Category", "Brand", "Purchase Price", "Selling Price", "Opening Stock"],
      [["Braided Type-C Cable", "CBL-001", "Data Cable", "Boat", 80, 249, 30]]
    );
    const valCsv = await callFile("/products/import/validate", tokOwner, csvBuf, "cables.csv");
    const commitCsv = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "cables.csv",
      fileFormat: "csv",
      importMode: "create_only",
      confirmOverwrite: false,
      preview: valCsv.json.data,
    });
    check("TC2: Valid CSV file imports cleanly", commitCsv.status === 200 && commitCsv.json.data.inserted === 1);

    console.log("\n=== 4. Test Cases 4-9, 11, 13, 19: Validation Failures, Blank Rows, Formula Injection, Retry & Error Reports ===");
    const badHeaders = ["Product Name", "SKU", "Category", "Model", "Compatible Models", "Purchase Price", "Selling Price", "Opening Stock", "Unit", "Status"];
    const badBuf = buildXlsxBuffer(badHeaders, [
      ["", "", "", "", "", "", "", "", "", ""], // TC11: blank row (skipped safely)
      ["Valid Earphone", "EP-001", "Earphones", "", "", 200, 599, 10, "PCS", "Active"], // valid
      ["Dup Earphone", "EP-001", "Earphones", "", "", 200, 599, 10, "PCS", "Active"], // TC4: duplicate SKU in file
      ["", "NO-NAME", "Charger", "", "", 100, 250, 5, "PCS", "Active"], // TC5: blank Product Name
      ["No SKU Item", "", "Charger", "", "", 100, 250, 5, "PCS", "Active"], // TC5: blank SKU
      ["Bad Price Item", "BP-001", "Charger", "", "", "abc", 250, 5, "PCS", "Active"], // TC6: invalid numeric
      ["Neg Stock Item", "NS-001", "Charger", "", "", 100, 250, -3, "PCS", "Active"], // TC7: negative stock
      ["Frac PCS Item", "FP-001", "Charger", "", "", 100, 250, 2.5, "PCS", "Active"], // fractional PCS rejected
      ["Unknown Cat Item", "UC-001", "Refrigerator", "", "", 100, 250, 5, "PCS", "Active"], // TC8: unknown category
      ["Inactive Cat Item", "IC-001", "Discontinued Gear", "", "", 100, 250, 5, "PCS", "Active"], // inactive category
      ["Unknown Model Glass", "UM-001", "Tempered Glass", "", "iPhone 99 Ultra", 40, 150, 5, "PCS", "Active"], // TC9: unknown mobile model
      ["Phone No Model", "PM-001", "Mobile Phones", "", "", 10000, 12000, 1, "PCS", "Active"], // missing mandatory Mobile model
      ["=CMD|'/C calc'!A0", "INJ-001", "Charger", "", "", 100, 250, 5, "PCS", "Active"], // formula injection sanitization
    ]);

    const badPreview = await callFile("/products/import/validate", tokOwner, badBuf, "errors.xlsx");
    const bs = badPreview.json.data.summary;
    const rows = badPreview.json.data.rows;
    check("TC11: Blank row skipped safely (totalRows=12, not 13)", bs.totalRows === 12, bs);
    check("TC4: Duplicate SKU in file flagged (duplicateRows >= 1)", bs.duplicateRows >= 1 && rows.some((r: any) => r.status === "duplicate" && r.errors.join(" ").includes("Duplicate SKU")));
    check("TC5: Blank required fields flagged", rows.some((r: any) => r.errors.join(" ").includes("Product Name is required")) && rows.some((r: any) => r.errors.join(" ").includes("SKU is required")));
    check("TC6: Invalid numeric text flagged", rows.some((r: any) => r.errors.join(" ").includes("Invalid Purchase Price")));
    check("TC7: Negative stock flagged", rows.some((r: any) => r.errors.join(" ").includes("Stock quantity cannot be negative")));
    check("Decimal precision check rejects 2.5 for PCS", rows.some((r: any) => r.errors.join(" ").includes("allows at most 0 decimal")));
    check("TC8: Unknown & inactive categories flagged", rows.some((r: any) => r.errors.join(" ").includes("Category not found")) && rows.some((r: any) => r.errors.join(" ").includes("is inactive")));
    check("TC9: Unknown mobile model flagged", rows.some((r: any) => r.errors.join(" ").includes("Unknown mobile model")));
    check("Mandatory category-specific field (Model for Mobile Phones) enforced", rows.some((r: any) => r.errors.join(" ").includes("Model is required")));
    const injRow = rows.find((r: any) => r.normalized.sku === "INJ-001");
    check("Formula injection stripped from text", injRow && !injRow.normalized.name.startsWith("="), injRow?.normalized?.name);

    // Commit valid subset (only valid rows inserted, invalid/duplicate never inserted!)
    const commitBad = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "errors.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      preview: badPreview.json.data,
    });
    check("Safe commit inserts ONLY valid rows (2) and skips invalid/duplicates", commitBad.status === 200 && commitBad.json.data.inserted === 2 && commitBad.json.data.failed === 9 && commitBad.json.data.duplicate === 1, commitBad.json?.data);

    // TC19: Import History & Downloadable Error Report
    const histRes = await callJson("GET", "/products/import/history", tokOwner);
    check("TC19: Import history records saved with counts", histRes.status === 200 && histRes.json.data.length >= 3);
    const errDl = await fetch(base + `/products/import/history/${commitBad.json.data.historyId}/error-report?format=xlsx`, {
      headers: { Authorization: `Bearer ${tokOwner}` },
    });
    const errWb = xlsx.read(Buffer.from(await errDl.arrayBuffer()), { type: "buffer" });
    const errSheetRows = xlsx.utils.sheet_to_json(errWb.Sheets["Error Report"]);
    check("TC19: Downloadable Excel error report contains failed rows & reasons", errDl.status === 200 && errSheetRows.length === 10, errSheetRows.length);

    // TC13: Retry after fixing errors
    const fixedBuf = buildXlsxBuffer(badHeaders, [
      ["Fixed Charger", "BP-001", "Charger", "", "", 120, 299, 5, "PCS", "Active"],
    ]);
    const valFixed = await callFile("/products/import/validate", tokOwner, fixedBuf, "fixed.xlsx");
    const commitFixed = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "fixed.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      preview: valFixed.json.data,
    });
    check("TC13: Retry import succeeds after fixing validation error", commitFixed.status === 200 && commitFixed.json.data.inserted === 1);

    console.log("\n=== 5. Test Case 10 & 18: Update-Existing Mode + RBAC Permissions ===");
    const updateBuf = buildXlsxBuffer(
      ["Product Name", "SKU", "Category", "Purchase Price", "Selling Price"],
      [["iPhone 15 Tempered Glass Pro", "TG-001", "Tempered Glass", 32, 169]]
    );
    // TC18: Adder staff lacks products:edit -> blocked from update mode on backend
    const permDenied = await callFile("/products/import/validate", tokAdder, updateBuf, "update.xlsx", { importMode: "create_and_update" });
    check("TC18: Staff without edit permission blocked from update-existing import on backend (403)", permDenied.status === 403);

    // Owner validates update mode -> must ask confirmation
    const valUpdate = await callFile("/products/import/validate", tokOwner, updateBuf, "update.xlsx", { importMode: "create_and_update" });
    check("TC10: Existing SKU detected with old vs new preview", valUpdate.status === 200 && valUpdate.json.data.summary.existingProducts === 1 && valUpdate.json.data.rows[0].existingMatch.oldSellingPrice === 150);

    const noConfirm = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "update.xlsx",
      fileFormat: "xlsx",
      importMode: "create_and_update",
      confirmOverwrite: false,
      preview: valUpdate.json.data,
    });
    check("TC10: Overwrite without explicit confirmation is refused (400)", noConfirm.status === 400);

    const withConfirm = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "update.xlsx",
      fileFormat: "xlsx",
      importMode: "create_and_update",
      confirmOverwrite: true,
      preview: valUpdate.json.data,
    });
    check("TC10: Confirmed update-existing updates TG-001 cleanly without duplicating SKU", withConfirm.status === 200 && withConfirm.json.data.updated === 1 && withConfirm.json.data.inserted === 0);

    console.log("\n=== 6. Test Case 12: Large File Batch Import (250 rows) ===");
    const largeRows: any[][] = [];
    for (let i = 1; i <= 250; i++) {
      largeRows.push([`Bulk Accessory ${i}`, `BLK-${String(i).padStart(4, "0")}`, "Mobile Accessories", "Generic", 50, 120, 4]);
    }
    const largeBuf = buildXlsxBuffer(["Product Name", "SKU", "Category", "Brand", "Purchase Price", "Selling Price", "Opening Stock"], largeRows);
    const valLarge = await callFile("/products/import/validate", tokOwner, largeBuf, "large_250.xlsx");
    const commitLarge = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "large_250.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      preview: valLarge.json.data,
    });
    check("TC12: Large 250-row Excel file imports cleanly in controlled batches", commitLarge.status === 200 && commitLarge.json.data.inserted === 250 && commitLarge.json.data.openingStockEntries === 250);

    console.log("\n=== 7. Test Cases 15, 16, 17 + Mobile Compatibility Shared SKU + Box Transfer ===");
    // TC15: Check TG-001 in normal Inventory listing
    const listRes = await callJson("GET", "/products", tokOwner);
    const tgProd = listRes.json.data.find((p: any) => p.sku === "TG-001");
    check("TC15: Imported product TG-001 appears in Inventory listing with stock=50 and 3 compatible models",
      tgProd && tgProd.current_stock === 50 && tgProd.compatibleModels?.length === 3 && Number(tgProd.selling_price) === 169,
      { stock: tgProd?.current_stock, models: tgProd?.compatibleModels?.length, sp: tgProd?.selling_price }
    );

    // Check Mobile Model compatibility lookup (iPhone 16 -> finds TG-001!)
    const iphone16 = await MobileModel.findOne({ where: { owner_id: owner.id, name: "iPhone 16" } });
    const compatLookup = await callJson("GET", `/inventory/mobile-models/${iphone16.id}/compatible-products`, tokOwner);
    check("Mobile Model compatibility lookup returns TG-001 when selecting iPhone 16",
      compatLookup.status === 200 && compatLookup.json.data.products.some((p: any) => p.sku === "TG-001")
    );

    // TC16: Sale against compatible model iPhone 16 deducts shared SKU TG-001 from 50 -> 48!
    const saleRes = await callJson("POST", "/sales", tokOwner, {
      customerId: cust.id,
      paymentMethod: "cash",
      paidAmount: 338,
      items: [{ productId: tgProd.id, quantity: 2, rate: 169, mobileModelId: iphone16.id, boxNumber: "B-TG-1", rackNumber: "R2" }],
    });
    check("TC16: Sale of 2 TG-001 against iPhone 16 succeeds", saleRes.status === 201);
    const tgStockAfterSale = await ProductStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id } });
    const tgBoxAfterSale = await ProductBoxStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id, box_number: "B-TG-1" } });
    check("Shared SKU stock reduced 50 -> 48 AND Box B-TG-1 reduced 50 -> 48",
      tgStockAfterSale.current_stock === 48 && tgBoxAfterSale.quantity === 48,
      { skuStock: tgStockAfterSale?.current_stock, boxStock: tgBoxAfterSale?.quantity }
    );

    // Box-to-box transfer: move 10 from B-TG-1 to B-TG-2 -> total SKU stock stays 48!
    const boxTrRes = await callJson("POST", "/inventory/boxes/transfer", tokOwner, {
      productId: tgProd.id,
      fromBox: "B-TG-1",
      fromRack: "R2",
      toBox: "B-TG-2",
      toRack: "R3",
      quantity: 10,
    });
    const tgStockAfterBoxTr = await ProductStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id } });
    const tgBoxes = await ProductBoxStock.findAll({ where: { product_id: tgProd.id, shop_id: shop.id } });
    const sumBoxes = tgBoxes.reduce((s: number, b: any) => s + Number(b.quantity), 0);
    check("Box-to-box transfer moves 10 units (38 + 10 = 48) without changing total SKU stock (48)",
      boxTrRes.status === 200 && tgStockAfterBoxTr.current_stock === 48 && sumBoxes === 48,
      { skuStock: tgStockAfterBoxTr?.current_stock, sumBoxes }
    );

    // TC16b: Purchase increases stock and allocates to Box B-TG-2
    const purRes = await callJson("POST", "/purchases", tokOwner, {
      supplierId: sup.id,
      paymentMethod: "cash",
      initialPaid: 320,
      items: [{ productId: tgProd.id, quantity: 10, rate: 32, boxNumber: "B-TG-2", rackNumber: "R3" }],
    });
    check("TC16: Purchase of 10 TG-001 into Box B-TG-2 succeeds", purRes.status === 201);
    const tgStockAfterPur = await ProductStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id } });
    const tgBoxesAfterPur = await ProductBoxStock.findAll({ where: { product_id: tgProd.id, shop_id: shop.id } });
    const sumBoxesAfterPur = tgBoxesAfterPur.reduce((s: number, b: any) => s + Number(b.quantity), 0);
    check("Purchase updates SKU stock 48 -> 58 and box sum matches 58", tgStockAfterPur.current_stock === 58 && sumBoxesAfterPur === 58);

    // TC17: Database Integrity Check — Ledger running sum === ProductStock.current_stock for ALL products!
    const allStocks = await ProductStock.findAll({ where: { owner_id: owner.id, shop_id: shop.id } });
    let integrityOk = true;
    for (const st of allStocks) {
      const txns = await InventoryTransaction.findAll({ where: { owner_id: owner.id, shop_id: shop.id, product_id: st.product_id } });
      const ledgerSum = txns.reduce((sum: number, t: any) => sum + Number(t.signed_quantity || 0), 0);
      if (ledgerSum !== Number(st.current_stock)) {
        integrityOk = false;
        console.error(`Mismatch for product #${st.product_id}: ledger=${ledgerSum}, stock=${st.current_stock}`);
      }
    }
    check("TC17: DB Integrity — Every product's InventoryTransaction ledger sum equals ProductStock.current_stock", integrityOk);

    // Check Mobile Inventory Analytics Report
    const repRes = await callJson("GET", `/reports/mobile-inventory?mobileModelId=${iphone16.id}`, tokOwner);
    check("Mobile Inventory Analytics report filters by Mobile Model and returns box/category/brand breakdowns",
      repRes.status === 200 &&
      repRes.json.data.summary.totalProducts >= 1 &&
      repRes.json.data.boxWiseStock.length >= 1 &&
      repRes.json.data.importHistory.length >= 1
    );

    console.log("\n=== 8. Box -> Rack -> Product Group (Company) -> Model Group Hierarchy & Search ===");
    const catGlass = catList.json.data.find((c: any) => c.name === "Tempered Glass");
    const catFolder = catList.json.data.find((c: any) => c.name === "Folder / Back Cover");

    // Create separate Storage Box -> Rack masters (Box 01 -> Rack 01 & 02; Box 02 -> Rack 01)
    const sb1 = await callJson("POST", "/inventory/storage-boxes", tokOwner, { boxNumber: "01", racks: ["01", "02"] });
    const sb2 = await callJson("POST", "/inventory/storage-boxes", tokOwner, { boxNumber: "02", racks: ["01"] });
    check("StorageBox & StorageRack masters created (Box 01 has Racks 01, 02; Box 02 has Rack 01)",
      sb1.status === 201 && sb1.json.data.racks.length === 2 && sb2.status === 201
    );

    // Create separate ProductGroup (Company) masters and verify multi-company same model code support (Apple A115 & OPPO A115)
    const pgOppo = await callJson("POST", "/inventory/product-groups", tokOwner, { name: "OPPO", code: "OP" });
    const pgVivo = await callJson("POST", "/inventory/product-groups", tokOwner, { name: "Vivo", code: "VV" });
    check("ProductGroup (Company) masters created", pgOppo.status === 201 && pgVivo.status === 201);

    const modAppleA115 = await callJson("POST", "/inventory/mobile-models", tokOwner, { brand: "Apple", name: "A115" });
    const modOppoA115 = await callJson("POST", "/inventory/mobile-models", tokOwner, { brand: "OPPO", name: "A115" });
    const modAppleIp12 = await callJson("POST", "/inventory/mobile-models", tokOwner, { brand: "Apple", name: "iPhone 12" });
    const modSamM12 = await callJson("POST", "/inventory/mobile-models", tokOwner, { brand: "Samsung", name: "M12" });
    check("Multiple models per company & duplicate model name across distinct companies (Apple A115 & OPPO A115) allowed",
      modAppleA115.status === 201 && modOppoA115.status === 201 && modAppleIp12.status === 201 && modSamM12.status === 201
    );

    // Populate Box 01 / Rack 01 with Apple (A115), OPPO (A115), Samsung (M12), and Box 02 / Rack 01 with Apple (iPhone 12)
    const pAppleA115 = await callJson("POST", "/products", tokOwner, {
      name: "Apple A115 Glass",
      sku: "HIER-APL-A115",
      category_id: catGlass.id,
      brand: "Apple",
      purchase_price: 40,
      selling_price: 120,
      opening_stock: 25,
      box_number: "01",
      rack_number: "01",
      compatible_model_ids: [modAppleA115.json.data.id],
    });
    const pOppoA115 = await callJson("POST", "/products", tokOwner, {
      name: "OPPO A115 Folder",
      sku: "HIER-OP-A115",
      category_id: catFolder.id,
      brand: "OPPO",
      purchase_price: 55,
      selling_price: 160,
      opening_stock: 15,
      box_number: "01",
      rack_number: "01",
      compatible_model_ids: [modOppoA115.json.data.id],
    });
    const pSamM12 = await callJson("POST", "/products", tokOwner, {
      name: "Samsung M12 Glass",
      sku: "HIER-SAM-M12",
      category_id: catGlass.id,
      brand: "Samsung",
      purchase_price: 35,
      selling_price: 100,
      opening_stock: 30,
      box_number: "01",
      rack_number: "02",
      compatible_model_ids: [modSamM12.json.data.id],
    });
    const pAppleIp12 = await callJson("POST", "/products", tokOwner, {
      name: "Apple iPhone 12 Glass",
      sku: "HIER-APL-IP12",
      category_id: catGlass.id,
      brand: "Apple",
      purchase_price: 60,
      selling_price: 199,
      opening_stock: 20,
      box_number: "02",
      rack_number: "01",
      compatible_model_ids: [modAppleIp12.json.data.id],
    });
    check("Hierarchy products created across Box 01/Rack 01, Box 01/Rack 02, and Box 02/Rack 01",
      pAppleA115.status === 201 && pOppoA115.status === 201 && pSamM12.status === 201 && pAppleIp12.status === 201
    );

    const hierAll = await callJson("GET", "/inventory/boxes/hierarchy?boxNumber=01", tokOwner);
    const box01 = hierAll.json.data.boxes.find((b: any) => b.box_number === "01");
    const rack01 = box01?.racks.find((r: any) => r.rack_number === "01");
    check("Box 01 -> Rack 01 holds multiple companies (Apple & OPPO) & Box 01 holds multiple racks (01 & 02)",
      hierAll.status === 200 &&
      box01?.racks.length >= 2 &&
      rack01?.companies.some((c: any) => c.company_name === "Apple") &&
      rack01?.companies.some((c: any) => c.company_name === "OPPO")
    );

    // Search same company (Apple) across multiple boxes (Box 01 and Box 02)
    const hierApple = await callJson("GET", "/inventory/boxes/hierarchy?company=Apple", tokOwner);
    const appleBoxes = (hierApple.json.data.boxes || []).map((b: any) => b.box_number);
    check("Same company (Apple) searchable across multiple Boxes (01 and 02)",
      hierApple.status === 200 && appleBoxes.includes("01") && appleBoxes.includes("02"),
      appleBoxes
    );

    // Search by Model Group (A115) & by Box + Rack in Catalog
    const hierModelA115 = await callJson("GET", "/inventory/boxes/hierarchy?model=A115", tokOwner);
    const catBoxRack = await callJson("GET", "/inventory/products?boxNumber=01&rackNumber=01", tokOwner);
    check("Search by Model (A115) & Catalog filter by Box/Rack (01/01) return exact items",
      hierModelA115.status === 200 &&
      hierModelA115.json.data.flatRows.length === 2 &&
      catBoxRack.status === 200 &&
      catBoxRack.json.data.length === 2
    );

    console.log(`\nSummary: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    server.close();
    await sequelize.close();
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

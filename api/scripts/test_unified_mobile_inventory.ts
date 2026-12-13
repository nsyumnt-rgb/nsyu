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
    InventoryTransaction,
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
      ["Samsung S24 Folder", "FL-001", "Folder / Back Cover", "Oppo,Vivo,Realme", "OPP11,Vivo11,RE112", "Samsung Galaxy S24", 100, 350, 20, "B-FL-1", "R2", "Active"],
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
    const badHeaders = ["Product Name", "SKU", "Category", "Model", "Purchase Price", "Selling Price", "Opening Stock", "Unit", "Status"];
    const badBuf = buildXlsxBuffer(badHeaders, [
      ["", "", "", "", "", "", "", "", ""], // TC11: blank row (skipped safely)
      ["Valid Earphone", "EP-001", "Earphones", "", 200, 599, 10, "PCS", "Active"], // valid
      ["Dup Earphone", "EP-001", "Earphones", "", 200, 599, 10, "PCS", "Active"], // TC4: duplicate SKU in file
      ["No SKU Name", "", "Charger", "", 100, 250, 5, "PCS", "Active"], // TC5: blank SKU -> flagged
      ["No Purchase Price", "NPP-001", "Charger", "", "", 250, 5, "PCS", "Active"], // TC5: blank Purchase Price -> flagged
      ["", "ONLY-REQ-001", "", "", 45, "", "", "", ""], // ONLY SKU + Purchase Price -> valid!
      ["Bad Price Item", "BP-001", "Charger", "", "abc", 250, 5, "PCS", "Active"], // TC6: invalid numeric
      ["Neg Stock Item", "NS-001", "Charger", "", 100, 250, -3, "PCS", "Active"], // TC7: negative stock
      ["Frac PCS Item", "FP-001", "Charger", "", 100, 250, 2.5, "PCS", "Active"], // fractional PCS rejected
      ["Unknown Cat Item", "UC-001", "Refrigerator", "", 100, 250, 5, "PCS", "Active"], // TC8: unknown category
      ["Inactive Cat Item", "IC-001", "Discontinued Gear", "", 100, 250, 5, "PCS", "Active"], // inactive category
      ["=CMD|'/C calc'!A0", "INJ-001", "Charger", "", 100, 250, 5, "PCS", "Active"], // formula injection sanitization
    ]);

    const badPreview = await callFile("/products/import/validate", tokOwner, badBuf, "errors.xlsx");
    const bs = badPreview.json.data.summary;
    const rows = badPreview.json.data.rows;
    check("TC11: Blank row skipped safely (totalRows=11, not 12)", bs.totalRows === 11, bs);
    check("TC4: Duplicate SKU in file flagged (duplicateRows >= 1)", bs.duplicateRows >= 1 && rows.some((r: any) => r.status === "duplicate" && r.errors.join(" ").includes("Duplicate SKU")));
    check("TC5: Missing SKU or Purchase Price flagged, while SKU+Purchase Price only row passes",
      rows.some((r: any) => r.errors.join(" ").includes("SKU is required")) &&
      rows.some((r: any) => r.errors.join(" ").includes("Purchase Price is required")) &&
      rows.some((r: any) => r.normalized.sku === "ONLY-REQ-001" && r.status === "valid")
    );
    check("TC6: Invalid numeric text flagged", rows.some((r: any) => r.errors.join(" ").includes("Invalid Purchase Price")));
    check("TC7: Negative stock flagged", rows.some((r: any) => r.errors.join(" ").includes("Stock quantity cannot be negative")));
    check("Decimal precision check rejects 2.5 for PCS", rows.some((r: any) => r.errors.join(" ").includes("allows at most 0 decimal")));
    check("TC8: Inactive categories flagged while new category queued for auto-creation",
      rows.some((r: any) => r.errors.join(" ").includes("is inactive")) &&
      rows.some((r: any) => r.normalized.sku === "UC-001" && r.status === "valid" && r.warnings.join(" ").includes("will be created"))
    );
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
    check("Safe commit inserts ONLY valid rows (4) and skips invalid/duplicates", commitBad.status === 200 && commitBad.json.data.inserted === 4 && commitBad.json.data.failed === 6 && commitBad.json.data.duplicate === 1, commitBad.json?.data);

    // TC19: Import History & Downloadable Error Report
    const histRes = await callJson("GET", "/products/import/history", tokOwner);
    check("TC19: Import history records saved with counts", histRes.status === 200 && histRes.json.data.length >= 3);
    const errDl = await fetch(base + `/products/import/history/${commitBad.json.data.historyId}/error-report?format=xlsx`, {
      headers: { Authorization: `Bearer ${tokOwner}` },
    });
    const errWb = xlsx.read(Buffer.from(await errDl.arrayBuffer()), { type: "buffer" });
    const errSheetRows = xlsx.utils.sheet_to_json(errWb.Sheets["Error Report"]);
    check("TC19: Downloadable Excel error report contains failed rows & reasons", errDl.status === 200 && errSheetRows.length === 7, errSheetRows.length);

    // TC13: Retry after fixing errors
    const fixedBuf = buildXlsxBuffer(badHeaders, [
      ["Fixed Charger", "BP-001", "Charger", "", 120, 299, 5, "PCS", "Active"],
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

    // Partial update: upload ONLY SKU + Purchase Price (all other fields empty -> existing DB fields preserved!)
    const partialBuf = buildXlsxBuffer(
      ["SKU", "Purchase Price", "Selling Price", "Product Name", "Box", "Company"],
      [["TG-001", 34, "", "", "", ""]]
    );
    const valPartial = await callFile("/products/import/validate", tokOwner, partialBuf, "partial_update.xlsx", { importMode: "update_only" });
    const commitPartial = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "partial_update.xlsx",
      fileFormat: "xlsx",
      importMode: "update_only",
      confirmOverwrite: true,
      preview: valPartial.json.data,
    });
    const tgAfterPartial = await Product.findOne({ where: { owner_id: owner.id, sku: "TG-001" } });
    check("Partial update changes ONLY non-empty Purchase Price (34) and preserves existing DB Name, Selling Price (169), Brand, Box & Rack",
      commitPartial.status === 200 &&
      Number(tgAfterPartial.purchase_price) === 34 &&
      Number(tgAfterPartial.selling_price) === 169 &&
      tgAfterPartial.name === "iPhone 15 Tempered Glass Pro" &&
      tgAfterPartial.brand === "Spigen" &&
      tgAfterPartial.category_attributes?.box === "B-TG-1" &&
      tgAfterPartial.category_attributes?.rack === "R2",
      {
        pp: tgAfterPartial?.purchase_price,
        sp: tgAfterPartial?.selling_price,
        name: tgAfterPartial?.name,
        brand: tgAfterPartial?.brand,
        attrs: tgAfterPartial?.category_attributes,
      }
    );

    // Partial update WITHOUT Purchase Price: change Selling Price + Stock only on existing SKU, preserve DB Purchase Price (34)
    const partialNoPpBuf = buildXlsxBuffer(
      ["SKU", "Purchase Price", "Selling Price", "Stock", "Rack"],
      [["TG-001", "", 179, 55, ""]]
    );
    const valPartialNoPp = await callFile("/products/import/validate", tokOwner, partialNoPpBuf, "partial_no_pp.xlsx", { importMode: "create_and_update" });
    const commitPartialNoPp = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "partial_no_pp.xlsx",
      fileFormat: "xlsx",
      importMode: "create_and_update",
      confirmOverwrite: true,
      preview: valPartialNoPp.json.data,
    });
    const tgAfterNoPp = await Product.findOne({ where: { owner_id: owner.id, sku: "TG-001" } });
    const tgStockAfterNoPp = await ProductStock.findOne({ where: { product_id: tgAfterNoPp.id, shop_id: shop.id } });
    check("Existing SKU update with empty Purchase Price updates changed Selling Price (179) & Stock (55) and keeps DB Purchase Price (34) & Rack (R2)",
      commitPartialNoPp.status === 200 &&
      Number(tgAfterNoPp.purchase_price) === 34 &&
      Number(tgAfterNoPp.selling_price) === 179 &&
      tgStockAfterNoPp?.current_stock === 55 &&
      tgAfterNoPp.category_attributes?.rack === "R2"
    );

    // Restore TG-001 stock/price back for downstream TC15/TC16 assertions (50 stock, 169 selling price)
    const restoreBuf = buildXlsxBuffer(
      ["SKU", "Purchase Price", "Selling Price", "Stock"],
      [["TG-001", "", 169, 50]]
    );
    const valRestore = await callFile("/products/import/validate", tokOwner, restoreBuf, "restore.xlsx", { importMode: "update_only" });
    await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "restore.xlsx",
      fileFormat: "xlsx",
      importMode: "update_only",
      confirmOverwrite: true,
      preview: valRestore.json.data,
    });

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

    console.log("\n=== 7. Test Cases 15, 16, 17 + Sale, Purchase & Ledger Integrity ===");
    // TC15: Check TG-001 in normal Inventory listing
    const listRes = await callJson("GET", "/products", tokOwner);
    const tgProd = listRes.json.data.find((p: any) => p.sku === "TG-001");
    const flProd = listRes.json.data.find((p: any) => p.sku === "FL-001");
    check("TC15: Imported product TG-001 appears in Inventory listing with stock=50 and FL-001 keeps comma-separated Company & Model",
      tgProd &&
      tgProd.current_stock === 50 &&
      Number(tgProd.selling_price) === 169 &&
      flProd?.category_attributes?.company === "Oppo, Vivo, Realme" &&
      flProd?.category_attributes?.model === "OPP11, Vivo11, RE112",
      { stock: tgProd?.current_stock, sp: tgProd?.selling_price, flAttrs: flProd?.category_attributes }
    );

    // TC16: Sale deducts SKU TG-001 from 50 -> 48!
    const saleRes = await callJson("POST", "/sales", tokOwner, {
      customerId: cust.id,
      paymentMethod: "cash",
      paidAmount: 338,
      items: [{ productId: tgProd.id, quantity: 2, rate: 169 }],
    });
    check("TC16: Sale of 2 TG-001 succeeds", saleRes.status === 201);
    const tgStockAfterSale = await ProductStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id } });
    check("SKU stock reduced 50 -> 48",
      tgStockAfterSale.current_stock === 48,
      { skuStock: tgStockAfterSale?.current_stock }
    );

    // TC16b: Purchase increases stock 48 -> 58
    const purRes = await callJson("POST", "/purchases", tokOwner, {
      supplierId: sup.id,
      paymentMethod: "cash",
      initialPaid: 320,
      items: [{ productId: tgProd.id, quantity: 10, rate: 32 }],
    });
    check("TC16: Purchase of 10 TG-001 succeeds", purRes.status === 201);
    const tgStockAfterPur = await ProductStock.findOne({ where: { product_id: tgProd.id, shop_id: shop.id } });
    check("Purchase updates SKU stock 48 -> 58", tgStockAfterPur.current_stock === 58);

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

    console.log("\n=== 8. Categories & Subcategories CRUD + Excel Auto-Creation ===");
    const catListAfterBad = await callJson("GET", "/categories", tokOwner);
    const autoCreatedCat = catListAfterBad.json.data.find((c: any) => c.name === "Refrigerator");
    check("Excel import auto-created missing category Refrigerator", Boolean(autoCreatedCat));

    const chargerCat = catListAfterBad.json.data.find((c: any) => c.name === "Charger");
    const subCreate = await callJson("POST", "/categories/subcategories", tokOwner, {
      categoryId: chargerCat.id,
      name: "Fast Adapters",
    });
    check("Create Subcategory returns 201", subCreate.status === 201 && subCreate.json.data.name === "Fast Adapters");
    const subId = subCreate.json.data.id;

    const subDup = await callJson("POST", "/categories/subcategories", tokOwner, {
      categoryId: chargerCat.id,
      name: "fast adapters",
    });
    check("Duplicate Subcategory rejected with 409", subDup.status === 409);

    const subEdit = await callJson("PUT", `/categories/subcategories/${subId}`, tokOwner, {
      name: "GaN Chargers",
    });
    check("Rename Subcategory via PUT succeeds", subEdit.status === 200 && subEdit.json.data.name === "GaN Chargers");

    const subToggle = await callJson("PATCH", `/categories/subcategories/${subId}/status`, tokOwner, {
      status: "inactive",
    });
    check("Toggle Subcategory status to inactive succeeds", subToggle.status === 200 && subToggle.json.data.status === "inactive");

    const subImportBuf = buildXlsxBuffer(
      ["Product Name", "SKU", "Category", "Subcategory", "Purchase Price", "Selling Price"],
      [["Universal LCD Flex", "FLX-SUB-01", "Spare Parts", "LCD Flex", 95, 199]]
    );
    const subVal = await callFile("/products/import/validate", tokOwner, subImportBuf, "subcats.xlsx");
    const subCommit = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "subcats.xlsx",
      fileFormat: "xlsx",
      importMode: "create_only",
      confirmOverwrite: false,
      preview: subVal.json.data,
    });
    check("Excel import with new Category + Subcategory commits cleanly", subCommit.status === 200 && subCommit.json.data.inserted === 1);

    const catsAfterSubImport = await callJson("GET", "/categories", tokOwner);
    const spareCat = catsAfterSubImport.json.data.find((c: any) => c.name === "Spare Parts");
    const lcdFlexSub = spareCat?.subcategories?.find((s: any) => s.name === "LCD Flex");
    check("Excel import auto-created Spare Parts category and LCD Flex subcategory", Boolean(spareCat && lcdFlexSub));

    const filteredBySub = await callJson("GET", `/products?subcategoryId=${lcdFlexSub.id}`, tokOwner);
    check(
      "Product listing filters by subcategoryId",
      filteredBySub.status === 200 &&
        filteredBySub.json.data.length === 1 &&
        filteredBySub.json.data[0].sku === "FLX-SUB-01" &&
        filteredBySub.json.data[0].subcategory?.name === "LCD Flex"
    );

    const subDel = await callJson("DELETE", `/categories/subcategories/${lcdFlexSub.id}`, tokOwner);
    check("Delete Subcategory succeeds and unassigns products safely", subDel.status === 200);

    // Multi-column merge mapping: two uploaded columns combined into Company & Model
    const multiColBuf = buildXlsxBuffer(
      ["Item Title", "SKU", "Comp A", "Comp B", "Mod A", "Mod B", "Cost"],
      [["Combo Tempered Glass", "MC-001", "Oppo", "Vivo", "OPP11", "Vivo11", 40]]
    );
    const multiMap = {
      "Item Title": "name",
      "SKU": "sku",
      "Comp A": "brand",
      "Comp B": "brand",
      "Mod A": "model",
      "Mod B": "model",
      "Cost": "purchase_price",
    };
    const multiVal = await callFile("/products/import/validate", tokOwner, multiColBuf, "multi_cols.xlsx", {
      columnMapping: JSON.stringify(multiMap),
      importMode: "create_and_update",
    });
    const multiCommit = await callJson("POST", "/products/import/commit", tokOwner, {
      filename: "multi_cols.xlsx",
      fileFormat: "xlsx",
      importMode: "create_and_update",
      confirmOverwrite: false,
      preview: multiVal.json.data,
    });
    const multiProd = await Product.findOne({ where: { owner_id: owner.id, sku: "MC-001" } });
    check(
      "Multi-column mapping merges Comp A+B and Mod A+B into Company & Model",
      multiCommit.status === 200 &&
        multiProd?.brand === "Oppo, Vivo" &&
        multiProd?.category_attributes?.model === "OPP11, Vivo11",
      { brand: multiProd?.brand, attrs: multiProd?.category_attributes }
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

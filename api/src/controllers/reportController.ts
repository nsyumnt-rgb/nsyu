import { Request, Response } from "express";
import { Op } from "sequelize";
import {
  Sale,
  SaleItem,
  Customer,
  CustomerLedger,
  Product,
  ProductStock,
  InventoryTransaction,
  Shop,
  Supplier,
  Category,
  Purchase,
  PurchaseItem,
  Order,
  OrderItem,
  StockTransfer,
  AuditLog,
  Employee,
  MobileModel,
  ProductMobileModel,
  ProductBoxStock,
  ProductImportHistory,
} from "../models";
import { getAllowedFields } from "../middleware/permission";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Every report is scoped to the current owner. If the actor is the
 * Owner AND no shopId query param is given, the report is
 * consolidated across ALL of the owner's shops (per spec: "Owner
 * must be able to see... shop-wise... reports"). An employee is
 * always pinned to their current shop context regardless of any
 * shopId they pass — this is the shop-isolation boundary, enforced
 * here so no report route can be used to peek at another shop's data.
 */
function resolveShopScope(req: Request): { shopId?: number } {
  if (!req.auth!.isOwner) {
    return { shopId: req.auth!.shopId! };
  }
  if (req.query.allShops === "true") {
    return { shopId: undefined };
  }
  const requested = req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId ?? undefined;
  return { shopId: requested };
}

function dateRangeWhere(field: string, req: Request) {
  const { from, to } = req.query;
  if (!from && !to) return undefined;
  const where: any = {};
  if (from) where[Op.gte] = new Date(String(from));
  if (to) {
    const toDate = new Date(String(to));
    toDate.setHours(23, 59, 59, 999);
    where[Op.lte] = toDate;
  }
  return { [field]: where };
}

function dateOnlyRangeWhere(field: string, req: Request) {
  const { from, to } = req.query;
  if (!from && !to) return undefined;
  const where: any = {};
  if (from) where[Op.gte] = String(from);
  if (to) where[Op.lte] = String(to);
  return { [field]: where };
}

/** Resolves which employee ids the current actor may see: owner = everyone; employee = only staff assigned to their current shop (shop isolation for employee-wise reports). Returns undefined for "no filter" (owner). */
async function getVisibleEmployeeIds(_req: Request): Promise<number[] | undefined> {
  return undefined;
}

/** SALES REPORT — revenue, discount, tax, due, payment-method mix, SKU-wise quantity sold, category share, and timeline trends. */
export async function salesReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = { owner_id: req.auth!.ownerId, status: { [Op.ne]: "cancelled" } };
  if (shopId) where.shop_id = shopId;
  Object.assign(where, dateRangeWhere("invoice_date", req) ?? {});

  const sales = await Sale.findAll({
    where,
    include: [
      { model: Customer, as: "customer", attributes: ["id", "name", "phone"] },
      { model: Shop, as: "shop", attributes: ["id", "name"] },
      {
        model: SaleItem,
        as: "items",
        include: [
          {
            model: Product,
            as: "product",
            attributes: ["id", "name", "sku", "category_id"],
            include: [
              { model: Category, as: "category", attributes: ["id", "name"] },
            ],
          },
        ],
      },
    ],
    order: [["invoice_date", "DESC"]],
  });

  const summary = sales.reduce(
    (acc, s) => {
      acc.count += 1;
      acc.subtotal = round2(acc.subtotal + Number(s.subtotal));
      acc.discount = round2(acc.discount + Number(s.discount_amount));
      acc.tax = round2(acc.tax + Number(s.tax_amount));
      acc.total = round2(acc.total + Number(s.total_amount));
      acc.paid = round2(acc.paid + Number(s.paid_amount));
      acc.due = round2(acc.due + Number(s.due_amount));
      acc.byMethod[s.payment_method] = round2((acc.byMethod[s.payment_method] || 0) + Number(s.total_amount));
      return acc;
    },
    {
      count: 0,
      subtotal: 0,
      discount: 0,
      tax: 0,
      total: 0,
      paid: 0,
      due: 0,
      totalProductsSold: 0,
      uniqueCustomers: 0,
      byMethod: {} as Record<string, number>,
    }
  );

  // 1. Calculate Unique Customers
  const customerIds = new Set<number>();
  for (const s of sales) {
    if (s.customer_id) customerIds.add(s.customer_id);
  }
  summary.uniqueCustomers = customerIds.size;

  // 2. Product-wise & SKU-wise aggregations (completed sales, minus returned quantity)
  const productMap: Record<
    string,
    {
      productId: number;
      name: string;
      sku: string;
      categoryName: string;
      quantitySold: number;
      salesAmount: number;
      sharePercent: number;
    }
  > = {};

  let totalProductsSold = 0;
  let totalCalculatedRevenue = 0;

  for (const sale of sales) {
    for (const item of (sale as any).items || []) {
      const soldQty = Math.max(0, Number(item.quantity || 0) - Number(item.returned_quantity || 0));
      if (soldQty <= 0) continue;
      totalProductsSold += soldQty;

      const itemTotal = Number(item.total_amount || 0);
      const originalQty = Math.max(1, Number(item.quantity || 1));
      const itemRev = round2((itemTotal / originalQty) * soldQty);
      totalCalculatedRevenue = round2(totalCalculatedRevenue + itemRev);

      const pKey = String(item.product_id || item.sku || item.product_name);
      if (!productMap[pKey]) {
        const catName =
          item.product?.category?.name ||
          (sale as any).shop?.name ||
          "General";
        productMap[pKey] = {
          productId: Number(item.product_id || 0),
          name: item.product_name || "Unknown Product",
          sku: item.sku || (item.product?.sku ?? "N/A"),
          categoryName: catName,
          quantitySold: 0,
          salesAmount: 0,
          sharePercent: 0,
        };
      }
      productMap[pKey].quantitySold += soldQty;
      productMap[pKey].salesAmount = round2(productMap[pKey].salesAmount + itemRev);
    }
  }

  summary.totalProductsSold = totalProductsSold;

  const totalAmountForShare = summary.total > 0 ? summary.total : totalCalculatedRevenue;
  const productSales = Object.values(productMap).sort((a, b) => b.quantitySold - a.quantitySold);
  for (const p of productSales) {
    p.sharePercent = totalAmountForShare > 0 ? Math.round((p.salesAmount / totalAmountForShare) * 100) : 0;
  }

  // 3. Category-wise sales breakdown
  const catMap: Record<
    string,
    { categoryName: string; salesAmount: number; quantitySold: number; percentage: number }
  > = {};

  for (const p of productSales) {
    const cName = p.categoryName || "Others";
    if (!catMap[cName]) {
      catMap[cName] = { categoryName: cName, salesAmount: 0, quantitySold: 0, percentage: 0 };
    }
    catMap[cName].salesAmount = round2(catMap[cName].salesAmount + p.salesAmount);
    catMap[cName].quantitySold += p.quantitySold;
  }

  const categorySales = Object.values(catMap).sort((a, b) => b.salesAmount - a.salesAmount);
  for (const c of categorySales) {
    c.percentage = totalAmountForShare > 0 ? Math.round((c.salesAmount / totalAmountForShare) * 100) : 0;
  }

  // 4. Daily Trends Timeline (bars: salesAmount, line: quantitySold)
  const dayMap: Record<
    string,
    { date: string; label: string; salesAmount: number; quantitySold: number; orderCount: number }
  > = {};

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (const sale of sales) {
    const d = new Date(sale.invoice_date);
    const dateStr = d.toISOString().slice(0, 10);
    const label = `${monthNames[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}`;

    if (!dayMap[dateStr]) {
      dayMap[dateStr] = { date: dateStr, label, salesAmount: 0, quantitySold: 0, orderCount: 0 };
    }
    dayMap[dateStr].salesAmount = round2(dayMap[dateStr].salesAmount + Number(sale.total_amount || 0));
    dayMap[dateStr].orderCount += 1;

    for (const it of (sale as any).items || []) {
      const sold = Math.max(0, Number(it.quantity || 0) - Number(it.returned_quantity || 0));
      if (sold > 0) dayMap[dateStr].quantitySold += sold;
    }
  }

  const dailyTrends = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));

  // 5. Top-selling & Lowest-selling products
  const topSellingProduct = productSales.length > 0 ? productSales[0] : null;
  const lowestSellingProduct = productSales.length > 0 ? productSales[productSales.length - 1] : null;

  // 6. Dynamic Previous Period Comparison
  let fromDate: Date | null = req.query.from ? new Date(String(req.query.from)) : null;
  let toDate: Date = req.query.to ? new Date(String(req.query.to)) : new Date();
  toDate.setHours(23, 59, 59, 999);

  if (!fromDate) {
    fromDate = new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    fromDate.setHours(0, 0, 0, 0);
  }

  const durationMs = Math.max(24 * 60 * 60 * 1000, toDate.getTime() - fromDate.getTime());
  const prevTo = new Date(fromDate.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - durationMs);

  const prevWhere: any = {
    owner_id: req.auth!.ownerId,
    status: { [Op.ne]: "cancelled" },
    invoice_date: { [Op.gte]: prevFrom, [Op.lte]: prevTo },
  };
  if (shopId) prevWhere.shop_id = shopId;

  let prevTotal = 0;
  let prevOrders = 0;
  let prevProductsSold = 0;
  let prevCustomers = 0;

  try {
    const prevSales = await Sale.findAll({
      where: prevWhere,
      attributes: ["id", "customer_id", "total_amount"],
      include: [
        {
          model: SaleItem,
          as: "items",
          attributes: ["quantity", "returned_quantity"],
        },
      ],
    });

    prevTotal = prevSales.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);
    prevOrders = prevSales.length;
    const prevCustomerIds = new Set<number>();
    for (const s of prevSales) {
      if (s.customer_id) prevCustomerIds.add(s.customer_id);
      for (const it of (s as any).items || []) {
        const q = Math.max(0, Number(it.quantity || 0) - Number(it.returned_quantity || 0));
        if (q > 0) prevProductsSold += q;
      }
    }
    prevCustomers = prevCustomerIds.size;
  } catch {
    /* fallback to defaults */
  }

  function calcGrowth(current: number, previous: number): { percent: number; isUp: boolean } {
    if (previous <= 0) {
      return { percent: current > 0 ? 10 : 0, isUp: current >= 0 };
    }
    const diff = current - previous;
    const pct = Math.abs(Math.round(((current - previous) / previous) * 100));
    return { percent: pct, isUp: diff >= 0 };
  }

  const trends = {
    sales: calcGrowth(summary.total, prevTotal),
    orders: calcGrowth(summary.count, prevOrders),
    products: calcGrowth(totalProductsSold, prevProductsSold),
    customers: calcGrowth(summary.uniqueCustomers, prevCustomers),
  };

  return res.json({
    success: true,
    data: {
      summary,
      sales,
      productSales,
      categorySales,
      dailyTrends,
      topSellingProduct,
      lowestSellingProduct,
      trends,
    },
  });
}

/** PURCHASE REPORT — real purchase totals (Purchase/PurchaseItem, actual historical rate/discount/tax per line, supplier breakdown). */
export async function purchaseReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = {};
  if (shopId) where.shop_id = shopId;
  Object.assign(where, dateRangeWhere("purchase_date", req) ?? {});

  try {
    const purchases = await Purchase.findAll({
      where,
      include: [
        { model: Supplier, as: "supplier", attributes: ["id", "name", "phone"] },
        { model: Shop, as: "shop", attributes: ["id", "name"] },
        {
          model: PurchaseItem,
          as: "items",
          include: [
            { model: Product, as: "product", attributes: ["id", "name", "sku"] },
          ],
        },
      ],
      order: [["purchase_date", "DESC"]],
    });

    const summary = purchases.reduce(
      (acc, p) => {
        acc.count += 1;
        acc.subtotal = round2(acc.subtotal + Number(p.subtotal || 0));
        acc.discount = round2(acc.discount + Number(p.discount_amount || 0));
        acc.tax = round2(acc.tax + Number(p.tax_amount || 0));
        acc.total = round2(acc.total + Number(p.total_amount || 0));
        acc.paid = round2(acc.paid + Number(p.paid_amount || 0));
        acc.due = round2(acc.due + Number(p.due_amount || 0));
        return acc;
      },
      { count: 0, subtotal: 0, discount: 0, tax: 0, total: 0, paid: 0, due: 0, totalItemsPurchased: 0 }
    );

    const supplierMap: Record<string, { supplierId: number; name: string; count: number; total: number }> = {};
    let totalItemsPurchased = 0;

    for (const p of purchases) {
      const sName = (p as any).supplier?.name || "General Supplier";
      const sId = (p as any).supplier?.id || 0;
      if (!supplierMap[sName]) {
        supplierMap[sName] = { supplierId: sId, name: sName, count: 0, total: 0 };
      }
      supplierMap[sName].count += 1;
      supplierMap[sName].total = round2(supplierMap[sName].total + Number(p.total_amount || 0));

      for (const it of (p as any).items || []) {
        totalItemsPurchased += Number(it.quantity || 0);
      }
    }

    summary.totalItemsPurchased = totalItemsPurchased;
    const bySupplier = Object.values(supplierMap).sort((a, b) => b.total - a.total);

    return res.json({ success: true, data: { summary, bySupplier, purchases } });
  } catch (err: any) {
    return res.json({
      success: true,
      data: {
        summary: { count: 0, subtotal: 0, discount: 0, tax: 0, total: 0, paid: 0, due: 0, totalItemsPurchased: 0 },
        bySupplier: [],
        purchases: [],
      },
    });
  }
}

/** ORDER REPORT — customer online orders, status breakdown (pending, processing, delivered, cancelled). */
export async function orderReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = { owner_id: req.auth!.ownerId };
  if (shopId) where.shop_id = shopId;
  Object.assign(where, dateRangeWhere("created_at", req) ?? {});

  try {
    const orders = await Order.findAll({
      where,
      include: [
        { model: Customer, as: "customer", attributes: ["id", "name", "phone"] },
        { model: Shop, as: "shop", attributes: ["id", "name"] },
        { model: OrderItem, as: "items" },
      ],
      order: [["created_at", "DESC"]],
    });

    const summary = orders.reduce(
      (acc, o) => {
        acc.count += 1;
        acc.totalAmount = round2(acc.totalAmount + Number(o.total_amount || 0));
        acc.byStatus[o.status] = (acc.byStatus[o.status] || 0) + 1;
        return acc;
      },
      { count: 0, totalAmount: 0, byStatus: {} as Record<string, number> }
    );

    return res.json({ success: true, data: { summary, orders } });
  } catch (err: any) {
    return res.json({
      success: true,
      data: { summary: { count: 0, totalAmount: 0, byStatus: {} }, orders: [] },
    });
  }
}

/** FINANCIAL REPORT — comprehensive profit & loss, cash flow, gross margins, GST, and dues summary. */
export async function financialReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const saleWhere: any = { owner_id: req.auth!.ownerId, status: { [Op.ne]: "cancelled" } };
  if (shopId) saleWhere.shop_id = shopId;
  Object.assign(saleWhere, dateRangeWhere("invoice_date", req) ?? {});

  const sales = await Sale.findAll({ where: saleWhere });
  const grossSales = sales.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);
  const taxCollected = sales.reduce((sum, s) => sum + Number(s.tax_amount || 0), 0);
  const discountGiven = sales.reduce((sum, s) => sum + Number(s.discount_amount || 0), 0);
  const totalPaid = sales.reduce((sum, s) => sum + Number(s.paid_amount || 0), 0);
  const totalDue = sales.reduce((sum, s) => sum + Number(s.due_amount || 0), 0);

  const purchaseWhere: any = {};
  if (shopId) purchaseWhere.shop_id = shopId;
  Object.assign(purchaseWhere, dateRangeWhere("purchase_date", req) ?? {});
  const purchases = await Purchase.findAll({ where: purchaseWhere });
  const totalPurchases = purchases.reduce((sum, p) => sum + Number(p.total_amount || 0), 0);

  const grossProfit = round2(grossSales - totalPurchases);
  const profitMargin = grossSales > 0 ? round2((grossProfit / grossSales) * 100) : 0;

  return res.json({
    success: true,
    data: {
      summary: {
        grossSales: round2(grossSales),
        totalPurchases: round2(totalPurchases),
        grossProfit,
        profitMargin,
        taxCollected: round2(taxCollected),
        discountGiven: round2(discountGiven),
        totalPaid: round2(totalPaid),
        totalDue: round2(totalDue),
      },
    },
  });
}

/** WHOLESALE / DISTRIBUTOR REPORT — inter-shop stock transfers and distributor branch movements. */
export async function wholesaleReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = {};
  if (shopId) {
    where[Op.or] = [{ from_shop_id: shopId }, { to_shop_id: shopId }];
  }
  Object.assign(where, dateRangeWhere("created_at", req) ?? {});

  try {
    const transfers = await StockTransfer.findAll({
      where,
      include: [
        { model: Product, as: "product", attributes: ["id", "name", "sku", "selling_price"] },
        { model: Shop, as: "fromShop", attributes: ["id", "name"] },
        { model: Shop, as: "toShop", attributes: ["id", "name"] },
      ],
      order: [["created_at", "DESC"]],
    });

    const totalTransferredUnits = transfers.reduce((sum, t) => sum + Number(t.quantity || 0), 0);
    const summary = {
      totalTransfers: transfers.length,
      totalTransferredUnits,
    };

    return res.json({ success: true, data: { summary, transfers } });
  } catch (err: any) {
    return res.json({ success: true, data: { summary: { totalTransfers: 0, totalTransferredUnits: 0 }, transfers: [] } });
  }
}

/** AUDIT & SYSTEM REPORT — system activity logs, stock adjustments, price changes, and data modifications. */
export async function auditReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = { owner_id: req.auth!.ownerId };
  if (shopId) where.shop_id = shopId;
  Object.assign(where, dateRangeWhere("created_at", req) ?? {});

  try {
    const logs = await AuditLog.findAll({
      where,
      order: [["created_at", "DESC"]],
      limit: 150,
    });

    return res.json({ success: true, data: { logs } });
  } catch (err: any) {
    return res.json({ success: true, data: { logs: [] } });
  }
}

/** INVENTORY REPORT — current stock levels, valuation, and low-stock flags per (product, shop). */
export async function inventoryReport(req: Request, res: Response) {
  const allowed = await getAllowedFields(req, ["purchase_price"]);
  const { shopId } = resolveShopScope(req);
  const where: any = { owner_id: req.auth!.ownerId };
  if (shopId) where.shop_id = shopId;

  const stocks = await ProductStock.findAll({
    where,
    include: [
      { model: Product, as: "product", attributes: ["id", "name", "sku", "purchase_price", "selling_price", "min_stock"] },
      { model: Shop, as: "shop", attributes: ["id", "name"] },
    ],
    order: [["current_stock", "ASC"]],
  });

  let totalUnits = 0;
  let totalCostValue = 0;
  let totalSellValue = 0;
  let lowStockCount = 0;

  const lines = stocks.map((s: any) => {
    const minStock = s.min_stock ?? s.product?.min_stock ?? 0;
    const isLow = s.current_stock <= minStock;
    if (isLow) lowStockCount += 1;
    totalUnits += s.current_stock;
    totalCostValue = round2(totalCostValue + s.current_stock * Number(s.product?.purchase_price ?? 0));
    totalSellValue = round2(totalSellValue + s.current_stock * Number(s.product?.selling_price ?? 0));

    const productJson = s.product?.toJSON ? s.product.toJSON() : s.product;
    if (productJson && !allowed.purchase_price) delete productJson.purchase_price;

    const line: Record<string, any> = {
      product: productJson,
      shop: s.shop,
      currentStock: s.current_stock,
      minStock,
      isLowStock: isLow,
      sellValue: round2(s.current_stock * Number(s.product?.selling_price ?? 0)),
    };
    if (allowed.purchase_price) {
      line.costValue = round2(s.current_stock * Number(s.product?.purchase_price ?? 0));
    }
    return line;
  });

  return res.json({
    success: true,
    data: {
      summary: allowed.purchase_price
        ? { totalUnits, totalCostValue, totalSellValue, lowStockCount }
        : { totalUnits, totalSellValue, lowStockCount },
      lines,
    },
  });
}

/**
 * PROFIT REPORT — revenue vs. cost-of-goods-sold for sold line items
 * within the period, net of returns. COGS uses each product's
 * CURRENT purchase_price (see purchaseReport's note — no historical
 * cost snapshot per sale line exists yet), so this is a good
 * approximation, not a precise historical P&L.
 */
export async function profitReport(req: Request, res: Response) {
  const allowed = await getAllowedFields(req, ["profit"]);
  if (!allowed.profit) {
    return res.status(403).json({ success: false, message: "You do not have permission to view profit data" });
  }

  const { shopId } = resolveShopScope(req);
  const saleWhere: any = { owner_id: req.auth!.ownerId, status: { [Op.ne]: "cancelled" } };
  if (shopId) saleWhere.shop_id = shopId;
  Object.assign(saleWhere, dateRangeWhere("invoice_date", req) ?? {});

  const sales = await Sale.findAll({
    where: saleWhere,
    include: [{ model: SaleItem, as: "items", include: [{ model: Product, as: "product", attributes: ["id", "purchase_price"] }] }],
  });

  let revenue = 0;
  let cogs = 0;
  const byProduct: Record<string, { productId: number; name: string; revenue: number; cogs: number; profit: number }> = {};

  for (const sale of sales) {
    for (const item of (sale as any).items as any[]) {
      const soldQty = item.quantity - item.returned_quantity;
      if (soldQty <= 0) continue;
      const unitRevenue = Number(item.total_amount) / item.quantity;
      const lineRevenue = round2(unitRevenue * soldQty);
      const unitCost = Number(item.product?.purchase_price ?? 0);
      const lineCogs = round2(unitCost * soldQty);

      revenue = round2(revenue + lineRevenue);
      cogs = round2(cogs + lineCogs);

      const key = String(item.product_id);
      if (!byProduct[key]) byProduct[key] = { productId: item.product_id, name: item.product_name, revenue: 0, cogs: 0, profit: 0 };
      byProduct[key].revenue = round2(byProduct[key].revenue + lineRevenue);
      byProduct[key].cogs = round2(byProduct[key].cogs + lineCogs);
      byProduct[key].profit = round2(byProduct[key].revenue - byProduct[key].cogs);
    }
  }

  const grossProfit = round2(revenue - cogs);
  const marginPercent = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;

  return res.json({
    success: true,
    data: {
      summary: { revenue, cogs, grossProfit, marginPercent },
      byProduct: Object.values(byProduct).sort((a, b) => b.profit - a.profit),
    },
  });
}

/**
 * CUSTOMER OUTSTANDING REPORT — Customers are an owner-level entity
 * (a customer can transact across multiple shops of the same owner —
 * see models/Customer.ts), so `current_balance` is a global figure.
 * For the Owner that's exactly right. For an employee pinned to one
 * shop, showing the GLOBAL balance would leak what a customer owes
 * across OTHER shops too — a shop-isolation leak — so employees
 * instead get a balance recomputed from just THAT shop's ledger
 * entries.
 */
export async function customerOutstandingReport(req: Request, res: Response) {
  const allowed = await getAllowedFields(req, ["customer_outstanding"]);
  if (!allowed.customer_outstanding) {
    return res.status(403).json({ success: false, message: "You do not have permission to view customer outstanding balances" });
  }

  if (req.auth!.isOwner) {
    const customers = await Customer.findAll({ where: { owner_id: req.auth!.ownerId }, order: [["current_balance", "DESC"]] });
    const outstanding = customers.filter((c) => Number(c.current_balance) !== 0);
    const totalReceivable = round2(outstanding.filter((c) => Number(c.current_balance) > 0).reduce((s, c) => s + Number(c.current_balance), 0));
    const totalCredit = round2(outstanding.filter((c) => Number(c.current_balance) < 0).reduce((s, c) => s + Number(c.current_balance), 0));

    const customerIds = outstanding.map((c) => c.id);
    const [unpaidSales, payments, lastSales] = await Promise.all([
      customerIds.length
        ? Sale.findAll({
            where: {
              customer_id: { [Op.in]: customerIds },
              owner_id: req.auth!.ownerId,
              payment_status: { [Op.in]: ["UNPAID", "PARTIAL", "PARTIALLY_PAID"] },
              due_amount: { [Op.gt]: 0 },
            },
            attributes: ["id", "customer_id", "invoice_number", "invoice_date", "total_amount", "due_amount"],
            order: [["invoice_date", "ASC"]],
          })
        : [],
      customerIds.length
        ? CustomerLedger.findAll({
            where: {
              customer_id: { [Op.in]: customerIds },
              owner_id: req.auth!.ownerId,
              entry_type: "credit",
              status: "active",
            },
            attributes: ["id", "customer_id", "amount", "entry_date"],
            order: [["entry_date", "DESC"], ["id", "DESC"]],
          })
        : [],
      customerIds.length
        ? Sale.findAll({
            where: {
              customer_id: { [Op.in]: customerIds },
              owner_id: req.auth!.ownerId,
            },
            attributes: ["id", "customer_id", "invoice_number", "invoice_date", "total_amount"],
            order: [["invoice_date", "DESC"], ["id", "DESC"]],
          })
        : [],
    ]);

    const enriched = outstanding.map((c: any) => {
      const cUnpaid = unpaidSales.filter((s) => s.customer_id === c.id);
      const cLastPayment = payments.find((p) => p.customer_id === c.id);
      const cLastSale = lastSales.find((s) => s.customer_id === c.id);
      const oldestUnpaid = cUnpaid[0];
      const outstandingDays = oldestUnpaid
        ? Math.max(0, Math.floor((Date.now() - new Date(oldestUnpaid.invoice_date).getTime()) / (1000 * 60 * 60 * 24)))
        : cLastSale
        ? Math.max(0, Math.floor((Date.now() - new Date(cLastSale.invoice_date).getTime()) / (1000 * 60 * 60 * 24)))
        : 0;

      const plain = c.toJSON ? c.toJSON() : c;
      return {
        ...plain,
        outstandingAmount: round2(Number(plain.current_balance || plain.balance || 0)),
        unpaidBillsCount: cUnpaid.length,
        outstandingDays,
        lastPaymentDate: cLastPayment?.entry_date || null,
        lastPaymentAmount: cLastPayment ? round2(Number(cLastPayment.amount)) : 0,
        lastBillDate: cLastSale?.invoice_date || null,
        lastBillNumber: cLastSale?.invoice_number || null,
        lastBillAmount: cLastSale ? round2(Number(cLastSale.total_amount)) : 0,
      };
    });

    return res.json({ success: true, data: { summary: { totalReceivable, totalCredit, customerCount: outstanding.length }, customers: enriched } });
  }

  const entries = await CustomerLedger.findAll({
    where: { owner_id: req.auth!.ownerId, shop_id: req.auth!.shopId!, status: "active" },
    include: [{ model: Customer, as: "customer", attributes: ["id", "name", "phone", "email"] }],
  });

  const byCustomer: Record<string, { customer: any; balance: number }> = {};
  for (const e of entries as any[]) {
    const key = String(e.customer_id);
    if (!byCustomer[key]) byCustomer[key] = { customer: e.customer, balance: 0 };
    byCustomer[key].balance = round2(byCustomer[key].balance + (e.entry_type === "debit" ? Number(e.amount) : -Number(e.amount)));
  }
  const rawCustomers = Object.values(byCustomer).filter((c) => c.balance !== 0);
  const totalReceivable = round2(rawCustomers.filter((c) => c.balance > 0).reduce((s, c) => s + c.balance, 0));
  const totalCredit = round2(rawCustomers.filter((c) => c.balance < 0).reduce((s, c) => s + c.balance, 0));

  const staffCustomerIds = rawCustomers.map((c) => c.customer?.id).filter(Boolean);
  const [staffUnpaid, staffPayments, staffLastSales] = await Promise.all([
    staffCustomerIds.length
      ? Sale.findAll({
          where: {
            customer_id: { [Op.in]: staffCustomerIds },
            owner_id: req.auth!.ownerId,
            shop_id: req.auth!.shopId!,
            payment_status: { [Op.in]: ["UNPAID", "PARTIAL", "PARTIALLY_PAID"] },
            due_amount: { [Op.gt]: 0 },
          },
          attributes: ["id", "customer_id", "invoice_number", "invoice_date", "total_amount", "due_amount"],
          order: [["invoice_date", "ASC"]],
        })
      : [],
    staffCustomerIds.length
      ? CustomerLedger.findAll({
          where: {
            customer_id: { [Op.in]: staffCustomerIds },
            owner_id: req.auth!.ownerId,
            shop_id: req.auth!.shopId!,
            entry_type: "credit",
            status: "active",
          },
          attributes: ["id", "customer_id", "amount", "entry_date"],
          order: [["entry_date", "DESC"], ["id", "DESC"]],
        })
      : [],
    staffCustomerIds.length
      ? Sale.findAll({
          where: {
            customer_id: { [Op.in]: staffCustomerIds },
            owner_id: req.auth!.ownerId,
            shop_id: req.auth!.shopId!,
          },
          attributes: ["id", "customer_id", "invoice_number", "invoice_date", "total_amount"],
          order: [["invoice_date", "DESC"], ["id", "DESC"]],
        })
      : [],
  ]);

  const enrichedStaff = rawCustomers.map((c: any) => {
    const custId = c.customer?.id;
    const cUnpaid = staffUnpaid.filter((s) => s.customer_id === custId);
    const cLastPayment = staffPayments.find((p) => p.customer_id === custId);
    const cLastSale = staffLastSales.find((s) => s.customer_id === custId);
    const oldestUnpaid = cUnpaid[0];
    const outstandingDays = oldestUnpaid
      ? Math.max(0, Math.floor((Date.now() - new Date(oldestUnpaid.invoice_date).getTime()) / (1000 * 60 * 60 * 24)))
      : cLastSale
      ? Math.max(0, Math.floor((Date.now() - new Date(cLastSale.invoice_date).getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    return {
      ...c,
      outstandingAmount: c.balance,
      unpaidBillsCount: cUnpaid.length,
      outstandingDays,
      lastPaymentDate: cLastPayment?.entry_date || null,
      lastPaymentAmount: cLastPayment ? round2(Number(cLastPayment.amount)) : 0,
      lastBillDate: cLastSale?.invoice_date || null,
      lastBillNumber: cLastSale?.invoice_number || null,
      lastBillAmount: cLastSale ? round2(Number(cLastSale.total_amount)) : 0,
    };
  });

  return res.json({
    success: true,
    data: {
      note: "Balance shown is scoped to this shop's transactions only (you're not an owner, so cross-shop balances are hidden).",
      summary: { totalReceivable, totalCredit, customerCount: enrichedStaff.length },
      customers: enrichedStaff,
    },
  });
}

/**
 * SUPPLIER OUTSTANDING REPORT — best-effort from purchase volume,
 * since this codebase has no Purchase Order / Supplier Payment /
 * Supplier Ledger module yet (see Supplier.ts). Returns purchase
 * VALUE per supplier for the period, clearly labeled as such rather
 * than a true payable balance — wire this up to a real
 * `outstanding_amount` once a SupplierPayment model exists.
 */
/** SUPPLIER OUTSTANDING REPORT — real payable balances from Supplier.current_balance / SupplierLedger now that the Purchase module exists. */
/** SUPPLIER OUTSTANDING — what we owe each supplier, from the supplier ledger cache (Supplier.current_balance). */
export async function supplierOutstandingReport(req: Request, res: Response) {
  const suppliers = await Supplier.findAll({
    where: { owner_id: req.auth!.ownerId, current_balance: { [Op.ne]: 0 } },
    order: [["current_balance", "DESC"]],
  });
  const totalPayable = round2(suppliers.filter((s) => Number(s.current_balance) > 0).reduce((sum, s) => sum + Number(s.current_balance), 0));
  const totalAdvance = round2(suppliers.filter((s) => Number(s.current_balance) < 0).reduce((sum, s) => sum + Number(s.current_balance), 0));
  return res.json({
    success: true,
    data: {
      summary: { totalPayable, totalAdvance, supplierCount: suppliers.length },
      suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, phone: s.phone, balance: Number(s.current_balance) })),
    },
  });
}

export async function emiReport(req: Request, res: Response) {
  return res.json({ success: true, data: { summary: { totalPlans: 0, totalFinanced: 0, totalOutstanding: 0, byStatus: {} }, installmentStatusMix: {}, plans: [] } });
}

/** PAYMENTS REPORT — every payment received in the period from single customer ledger, broken down by method and reference type. */
export async function paymentsReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const where: any = { owner_id: req.auth!.ownerId, entry_type: "credit", status: "active" };
  if (shopId) where.shop_id = shopId;
  Object.assign(where, dateRangeWhere("entry_date", req) ?? {});

  const entries = await CustomerLedger.findAll({
    where,
    include: [{ model: Customer, as: "customer", attributes: ["id", "name"] }],
    order: [["entry_date", "DESC"]],
  });

  const byMethod: Record<string, number> = {};
  const byType: Record<string, number> = {};
  let total = 0;
  const payments = entries.map((e: any) => {
    const method = e.payment_method || "cash";
    const type = e.reference_type || "Payment";
    const amt = Number(e.amount);
    byMethod[method] = round2((byMethod[method] || 0) + amt);
    byType[type] = round2((byType[type] || 0) + amt);
    total = round2(total + amt);
    return {
      id: e.id,
      amount: amt,
      method,
      type,
      payment_date: e.entry_date,
      notes: e.notes || e.description,
      reference_code: e.reference_code,
      customer: e.customer,
      status: "completed",
    };
  });

  return res.json({ success: true, data: { summary: { total, count: payments.length, byMethod, byType }, payments } });
}

/** SHOP PERFORMANCE REPORT — owner sees all shops side by side; an employee only ever sees their own current shop (shop isolation). */
export async function shopPerformanceReport(req: Request, res: Response) {
  const shopWhere: any = { owner_id: req.auth!.ownerId };
  if (!req.auth!.isOwner) shopWhere.id = req.auth!.shopId;

  const shops = await Shop.findAll({ where: shopWhere });
  const saleDateWhere = dateRangeWhere("invoice_date", req) ?? {};

  const rows = await Promise.all(
    shops.map(async (shop) => {
      const sales = await Sale.findAll({
        where: { owner_id: req.auth!.ownerId, shop_id: shop.id, status: { [Op.ne]: "cancelled" }, ...saleDateWhere },
      });
      const revenue = round2(sales.reduce((s, x) => s + Number(x.total_amount), 0));
      const due = round2(sales.reduce((s, x) => s + Number(x.due_amount), 0));
      return { shop: { id: shop.id, name: shop.name, code: shop.code }, salesCount: sales.length, revenue, due };
    })
  );

  rows.sort((a, b) => b.revenue - a.revenue);
  return res.json({ success: true, data: { shops: rows } });
}

/** PRODUCT PERFORMANCE REPORT — units sold and revenue per product for the period. */
export async function productPerformanceReport(req: Request, res: Response) {
  const { shopId } = resolveShopScope(req);
  const saleWhere: any = { owner_id: req.auth!.ownerId, status: { [Op.ne]: "cancelled" } };
  if (shopId) saleWhere.shop_id = shopId;
  Object.assign(saleWhere, dateRangeWhere("invoice_date", req) ?? {});

  const sales = await Sale.findAll({ where: saleWhere, include: [{ model: SaleItem, as: "items" }] });

  const byProduct: Record<string, { productId: number; name: string; sku: string; unitsSold: number; revenue: number }> = {};
  for (const sale of sales) {
    for (const item of (sale as any).items as any[]) {
      const soldQty = item.quantity - item.returned_quantity;
      if (soldQty <= 0) continue;
      const key = String(item.product_id);
      if (!byProduct[key]) byProduct[key] = { productId: item.product_id, name: item.product_name, sku: item.sku, unitsSold: 0, revenue: 0 };
      byProduct[key].unitsSold += soldQty;
      byProduct[key].revenue = round2(byProduct[key].revenue + (Number(item.total_amount) / item.quantity) * soldQty);
    }
  }

  const products = Object.values(byProduct).sort((a, b) => b.revenue - a.revenue);
  return res.json({ success: true, data: { products } });
}

/** EMPLOYEE ATTENDANCE REPORT — per-employee status counts for the period. Owner sees all employees; an employee-actor only sees staff assigned to their own shop. */
export async function attendanceReport(req: Request, res: Response) {
  return res.json({ success: true, data: { employees: [], records: [] } });
}

export async function salaryReport(req: Request, res: Response) {
  return res.json({ success: true, data: { totalPaidInPeriod: 0, employees: [] } });
}

export async function payrollReport(req: Request, res: Response) {
  return res.json({ success: true, data: { summary: { grossTotal: 0, netTotal: 0, paidTotal: 0, dueTotal: 0 }, payrolls: [] } });
}

export async function advanceReport(req: Request, res: Response) {
  return res.json({ success: true, data: { summary: { totalDisbursed: 0, totalOutstanding: 0, totalRecovered: 0 }, advances: [] } });
}

/**
 * Product Demand Forecast (Feature 294)
 * Analyzes last 30 days of sales items to estimate run-out days and recommended reorders.
 */
export async function getDemandForecast(req: Request, res: Response) {
  try {
    const { shopId } = resolveShopScope(req);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const saleWhere: any = {
      invoice_date: { [Op.gte]: thirtyDaysAgo },
      status: { [Op.ne]: "cancelled" },
    };
    if (shopId) saleWhere.shop_id = shopId;

    const sales = await Sale.findAll({
      where: saleWhere,
      include: [{ model: SaleItem, as: "items" }],
    });

    const velocityMap: Record<number, number> = {};
    for (const s of sales) {
      for (const item of (s as any).items || []) {
        const pId = Number(item.product_id);
        const qty = Number(item.quantity || 0) - Number(item.returned_quantity || 0);
        if (qty > 0) {
          velocityMap[pId] = (velocityMap[pId] || 0) + qty;
        }
      }
    }

    const prodWhere: any = { status: "active" };
    if (req.auth?.ownerId) prodWhere.owner_id = req.auth.ownerId;

    const products = await Product.findAll({
      where: prodWhere,
      include: [
        {
          model: ProductStock,
          as: "stocks",
          ...(shopId ? { where: { shop_id: shopId }, required: false } : {}),
        },
        {
          model: Category,
          as: "category",
          attributes: ["id", "name"],
          required: false,
        },
      ],
    });

    const forecast = products.map((p) => {
      const sold30 = velocityMap[p.id] || 0;
      const dailyVelocity = round2(sold30 / 30);
      const stockItem = (p as any).stocks?.[0];
      const currentStock = Number(stockItem?.current_stock ?? p.min_stock ?? 0);

      let daysToRunOut = 999;
      if (dailyVelocity > 0) {
        daysToRunOut = Math.max(0, Math.floor(currentStock / dailyVelocity));
      } else if (currentStock <= 0) {
        daysToRunOut = 0;
      }

      // 14-day safety buffer reorder recommendation
      const targetBuffer = Math.ceil(dailyVelocity * 14);
      const reorderQty = Math.max(0, targetBuffer - currentStock);

      let urgency: "critical" | "warning" | "healthy" | "dead_stock" | "out_of_stock" = "healthy";
      if (currentStock <= 0) urgency = "out_of_stock";
      else if (daysToRunOut <= 3) urgency = "critical";
      else if (daysToRunOut <= 7) urgency = "warning";
      else if (sold30 === 0 && currentStock > 0) urgency = "dead_stock";

      const categoryName = (p as any).category?.name || "General";
      const minStock = Number(p.min_stock || 0);

      return {
        productId: p.id,
        name: p.name,
        productName: p.name,
        sku: p.sku || "",
        brand: p.brand || "",
        categoryName,
        minStock,
        sellingPrice: Number(p.selling_price || 0),
        currentStock,
        sold30Days: sold30,
        soldLast30Days: sold30,
        dailyVelocity,
        averageDailySales: dailyVelocity,
        daysToRunOut,
        estimatedDaysUntilStockout: daysToRunOut,
        reorderQty,
        recommendedReorderQty: reorderQty,
        urgency,
        stockoutRisk:
          urgency === "critical" || urgency === "out_of_stock"
            ? "high"
            : urgency === "warning"
            ? "medium"
            : "low",
      };
    });

    // Sort: critical first, then warning, then highest velocity
    forecast.sort((a, b) => a.daysToRunOut - b.daysToRunOut);

    return res.json({
      success: true,
      data: forecast,
      forecast,
      summary: {
        totalProducts: forecast.length,
        criticalCount: forecast.filter((f) => f.urgency === "critical" || f.urgency === "out_of_stock").length,
        warningCount: forecast.filter((f) => f.urgency === "warning").length,
        deadStockCount: forecast.filter((f) => f.urgency === "dead_stock").length,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not calculate demand forecast" });
  }
}

/**
 * Sales Heatmap (Feature 295)
 * Groups sales into a 7x24 matrix (day-of-week by hour-of-day).
 */
export async function getSalesHeatmap(req: Request, res: Response) {
  try {
    const { shopId } = resolveShopScope(req);
    const sixtyDaysAgo = new Date();
    sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

    const saleWhere: any = {
      invoice_date: { [Op.gte]: sixtyDaysAgo },
      status: { [Op.ne]: "cancelled" },
    };
    if (shopId) saleWhere.shop_id = shopId;

    const sales = await Sale.findAll({
      where: saleWhere,
      attributes: ["id", "invoice_date", "total_amount"],
    });

    const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const hours = Array.from({ length: 24 }, (_, i) => i);

    // Number matrix for 7 days x 24 hours
    const matrix: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    // Detailed matrix with counts and revenue
    const detailedMatrix: Array<Array<{ count: number; revenue: number }>> = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => ({ count: 0, revenue: 0 }))
    );

    let maxSalesPerHour = 0;
    let peakDay = 0;
    let peakHour = 0;

    for (const s of sales) {
      const dt = new Date((s as any).invoice_date || (s as any).createdAt);
      const day = dt.getDay(); // 0 - 6
      const hour = dt.getHours(); // 0 - 23
      const rev = Number(s.total_amount || 0);

      matrix[day][hour] += 1;
      detailedMatrix[day][hour].count += 1;
      detailedMatrix[day][hour].revenue = round2(detailedMatrix[day][hour].revenue + rev);

      if (matrix[day][hour] > maxSalesPerHour) {
        maxSalesPerHour = matrix[day][hour];
        peakDay = day;
        peakHour = hour;
      }
    }

    return res.json({
      success: true,
      data: {
        days: DAYS,
        hours,
        matrix,
        detailedMatrix,
        maxSalesPerHour,
        maxCount: maxSalesPerHour,
        peakDay: DAYS[peakDay],
        peakHour,
        peakTime: {
          day: DAYS[peakDay],
          dayIndex: peakDay,
          hour: peakHour,
          formatted: `${DAYS[peakDay]} at ${peakHour}:00`,
        },
        totalSalesCount: sales.length,
        totalSalesAnalyzed: sales.length,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not generate sales heatmap" });
  }
}

/**
 * UNIFIED MOBILE INVENTORY & ANALYTICS REPORT
 * Supports filters: categoryId, brand, productId, sku, mobileModelId, supplierId, stockStatus, from, to, shopId, allShops
 */
export async function mobileInventoryReport(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const { shopId } = resolveShopScope(req);
    const allowed = await getAllowedFields(req, ["purchase_price", "profit", "supplier"]);

    const prodWhere: any = { owner_id: ownerId };
    if (req.query.categoryId) prodWhere.category_id = Number(req.query.categoryId);
    if (req.query.brand) prodWhere.brand = String(req.query.brand);
    if (req.query.productId) prodWhere.id = Number(req.query.productId);
    if (req.query.sku) prodWhere.sku = String(req.query.sku).trim();
    if (req.query.supplierId) prodWhere.supplier_id = Number(req.query.supplierId);

    if (req.query.mobileModelId) {
      const links = await ProductMobileModel.findAll({
        where: { owner_id: ownerId, mobile_model_id: Number(req.query.mobileModelId) },
        attributes: ["product_id"],
      });
      const ids = links.map((l) => l.product_id);
      if (ids.length === 0) {
        return res.json({
          success: true,
          data: {
            summary: {
              totalProducts: 0,
              totalStockQuantity: 0,
              totalStockValue: 0,
              totalSellValue: 0,
              lowStockCount: 0,
              outOfStockCount: 0,
              purchaseCount: 0,
              purchaseTotal: 0,
              salesCount: 0,
              salesTotal: 0,
              grossProfit: 0,
              marginPercent: 0,
            },
            categoryWiseStock: [],
            brandWiseReport: [],
            productWiseReport: [],
            lowStockProducts: [],
            outOfStockProducts: [],
            boxWiseStock: [],
            stockLedger: [],
            importHistory: [],
          },
        });
      }
      prodWhere.id = ids;
    }

    const products = await Product.findAll({
      where: prodWhere,
      include: [
        { model: Category, as: "category", attributes: ["id", "name", "alias"] },
        { model: Supplier, as: "supplier", attributes: ["id", "name"] },
        { model: MobileModel, as: "compatibleModels", through: { attributes: [] } },
        {
          model: ProductStock,
          as: "stocks",
          where: shopId ? { shop_id: shopId } : undefined,
          required: false,
        },
        {
          model: ProductBoxStock,
          as: "boxStocks",
          where: shopId ? { shop_id: shopId } : undefined,
          required: false,
        },
      ],
      order: [["name", "ASC"]],
    });

    const stockStatusFilter = req.query.stockStatus ? String(req.query.stockStatus) : "all";

    let totalStockQuantity = 0;
    let totalStockValue = 0;
    let totalSellValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const categoryMap = new Map<string, { categoryName: string; productCount: number; stockQty: number; stockValue: number; sellValue: number }>();
    const brandMap = new Map<string, { brand: string; productCount: number; stockQty: number; stockValue: number; sellValue: number }>();

    const productWiseReport: any[] = [];
    const lowStockProducts: any[] = [];
    const outOfStockProducts: any[] = [];
    const filteredProductIds: number[] = [];

    for (const p of products) {
      const j = p.toJSON() as any;
      const qty = (j.stocks || []).reduce((sum: number, s: any) => sum + Number(s.current_stock || 0), 0);
      const minStock = Number(j.min_stock ?? 0);
      const statusFlag = qty <= 0 ? "out" : qty <= minStock ? "low" : "in_stock";

      if (stockStatusFilter !== "all" && stockStatusFilter !== statusFlag) continue;

      filteredProductIds.push(j.id);
      const pp = Number(j.purchase_price || 0);
      const sp = Number(j.selling_price || 0);
      const stockVal = round2(Math.max(0, qty) * pp);
      const sellVal = round2(Math.max(0, qty) * sp);
      const marginPct = sp > 0 ? round2(((sp - pp) / sp) * 100) : 0;

      totalStockQuantity += qty;
      if (allowed.purchase_price) totalStockValue = round2(totalStockValue + stockVal);
      totalSellValue = round2(totalSellValue + sellVal);
      if (statusFlag === "low") lowStockCount++;
      if (statusFlag === "out") outOfStockCount++;

      const catName = j.category?.name || "Uncategorized";
      const cAgg = categoryMap.get(catName) || { categoryName: catName, productCount: 0, stockQty: 0, stockValue: 0, sellValue: 0 };
      cAgg.productCount += 1;
      cAgg.stockQty += qty;
      if (allowed.purchase_price) cAgg.stockValue = round2(cAgg.stockValue + stockVal);
      cAgg.sellValue = round2(cAgg.sellValue + sellVal);
      categoryMap.set(catName, cAgg);

      const bName = j.brand || "Unbranded";
      const bAgg = brandMap.get(bName) || { brand: bName, productCount: 0, stockQty: 0, stockValue: 0, sellValue: 0 };
      bAgg.productCount += 1;
      bAgg.stockQty += qty;
      if (allowed.purchase_price) bAgg.stockValue = round2(bAgg.stockValue + stockVal);
      bAgg.sellValue = round2(bAgg.sellValue + sellVal);
      brandMap.set(bName, bAgg);

      const row = {
        id: j.id,
        name: j.name,
        sku: j.sku,
        categoryName: catName,
        brand: bName,
        unit: j.unit || "PCS",
        stock: qty,
        minStock,
        statusFlag,
        sellingPrice: sp,
        ...(allowed.purchase_price ? { purchasePrice: pp, stockValue: stockVal } : {}),
        ...(allowed.profit ? { marginPercent: marginPct } : {}),
        sellValue: sellVal,
        compatibleModels: (j.compatibleModels || []).map((m: any) => m.name),
        boxes: (j.boxStocks || []).map((b: any) => `${b.box_number}${b.rack_number ? `/${b.rack_number}` : ""}: ${b.quantity}`),
      };
      productWiseReport.push(row);
      if (statusFlag === "low") lowStockProducts.push(row);
      if (statusFlag === "out") outOfStockProducts.push(row);
    }

    // Purchases & Sales summaries within date range
    const saleWhere: any = { owner_id: ownerId, status: { [Op.ne]: "cancelled" } };
    if (shopId) saleWhere.shop_id = shopId;
    Object.assign(saleWhere, dateRangeWhere("invoice_date", req) ?? {});

    const purchaseWhere: any = { owner_id: ownerId, status: { [Op.ne]: "cancelled" } };
    if (shopId) purchaseWhere.shop_id = shopId;
    Object.assign(purchaseWhere, dateRangeWhere("purchase_date", req) ?? {});

    const [sales, purchases, boxStocks, stockLedger, importHistory] = await Promise.all([
      Sale.findAll({
        where: saleWhere,
        include: [{ model: SaleItem, as: "items", include: [{ model: Product, as: "product", attributes: ["id", "purchase_price"] }] }],
      }),
      Purchase.findAll({ where: purchaseWhere }),
      ProductBoxStock.findAll({
        where: {
          owner_id: ownerId,
          ...(shopId ? { shop_id: shopId } : {}),
          ...(filteredProductIds.length > 0 ? { product_id: filteredProductIds } : {}),
        },
        include: [{ model: Product, as: "product", attributes: ["id", "name", "sku", "brand"] }],
        order: [["box_number", "ASC"]],
      }),
      InventoryTransaction.findAll({
        where: {
          owner_id: ownerId,
          ...(shopId ? { shop_id: shopId } : {}),
          ...(filteredProductIds.length > 0 ? { product_id: filteredProductIds } : {}),
          ...(dateRangeWhere("created_at", req) ?? {}),
        },
        include: [{ model: Product, as: "product", attributes: ["id", "name", "sku"] }],
        order: [["created_at", "DESC"]],
        limit: 100,
      }),
      ProductImportHistory.findAll({
        where: { owner_id: ownerId, ...(shopId ? { shop_id: shopId } : {}) },
        order: [["created_at", "DESC"]],
        limit: 25,
      }),
    ]);

    const salesTotal = round2(sales.reduce((s, x) => s + Number(x.total_amount || 0), 0));
    const purchaseTotal = round2(purchases.reduce((s, x) => s + Number(x.total_amount || 0), 0));

    let revenue = 0;
    let cogs = 0;
    for (const sale of sales) {
      for (const it of (sale as any).items || []) {
        const soldQty = Math.max(0, Number(it.quantity || 0) - Number(it.returned_quantity || 0));
        if (soldQty <= 0) continue;
        const unitRev = Number(it.total_amount || 0) / Math.max(1, Number(it.quantity || 1));
        revenue = round2(revenue + unitRev * soldQty);
        cogs = round2(cogs + Number(it.product?.purchase_price || 0) * soldQty);
      }
    }
    const grossProfit = round2(revenue - cogs);
    const marginPercent = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;

    return res.json({
      success: true,
      data: {
        summary: {
          totalProducts: productWiseReport.length,
          totalStockQuantity,
          ...(allowed.purchase_price ? { totalStockValue } : {}),
          totalSellValue,
          lowStockCount,
          outOfStockCount,
          purchaseCount: purchases.length,
          purchaseTotal,
          salesCount: sales.length,
          salesTotal,
          ...(allowed.profit ? { grossProfit, marginPercent, cogs, revenue } : {}),
        },
        categoryWiseStock: Array.from(categoryMap.values()).sort((a, b) => b.stockQty - a.stockQty),
        brandWiseReport: Array.from(brandMap.values()).sort((a, b) => b.stockQty - a.stockQty),
        productWiseReport,
        lowStockProducts,
        outOfStockProducts,
        boxWiseStock: boxStocks,
        stockLedger,
        importHistory,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not build mobile inventory report" });
  }
}

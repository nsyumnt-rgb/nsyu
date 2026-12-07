import { Request, Response } from "express";
import { Op } from "sequelize";
import {
  Sale,
  Order,
  Purchase,
  CustomerLedger,
  Product,
  Customer,
  InventoryTransaction,
} from "../models";
import { buildOrderLookupConditions } from "./orderController";
import { buildSaleLookupConditions } from "./saleController";
import { ILIKE } from "../utils/dbLike";

/**
 * Universal Reference Resolver:
 * Resolves any record identifier (invoice_number,
 * SKU, transaction_id, customer, payment, order_number) to its canonical
 * route, record type, and database ID.
 */
export async function resolveReference(req: Request, res: Response) {
  const ref = String(req.query.ref || "").trim();
  if (!ref) {
    return res.status(400).json({ success: false, message: "ref query parameter is required" });
  }

  const ownerId = req.auth!.ownerId;
  const cleanRef = ref.replace(/^[#\s]+/, "").trim();
  const upper = cleanRef.toUpperCase();

  // New-style numbers: B/O/P/PU + YYMMDDHHmmss, e.g. B261201094924 (older bills use I).
  const stamp = /^([IBOP])\d{12}$/.exec(upper)?.[1];

  // 1. Sales Invoice: starts with "INV" or has invoice-like structure
  if (stamp === "I" || stamp === "B" || upper.startsWith("INV") || upper.includes("INV-")) {
    const sale = await Sale.findOne({
      where: { owner_id: ownerId, [Op.or]: buildSaleLookupConditions(cleanRef) },
      attributes: ["id", "invoice_number", "total_amount", "customer_id", "status"],
    });
    if (sale) {
      return res.json({
        success: true,
        data: {
          type: "sale",
          id: sale.id,
          reference: sale.invoice_number,
          route: `/app/sales/${sale.id}`,
          title: `Invoice ${sale.invoice_number}`,
          record: sale,
        },
      });
    }
  }

  // 1b. Customer Order: starts with "ORD"
  if (stamp === "O" || upper.startsWith("ORD") || upper.includes("ORD-")) {
    const order = await Order.findOne({
      where: { owner_id: ownerId, [Op.or]: buildOrderLookupConditions(cleanRef) },
      attributes: ["id", "order_number", "total_amount", "customer_id", "status"],
    });
    if (order) {
      return res.json({
        success: true,
        data: {
          type: "order",
          id: order.id,
          reference: order.order_number,
          route: `/app/orders/${order.id}`,
          title: `Order ${order.order_number}`,
          record: order,
        },
      });
    }
  }

  // 1c. Purchase: PU + date-time, or older PUR000001
  if (/^PU\d{12}$/.test(upper) || /^PUR-?\d+$/.test(upper)) {
    const purchase = await Purchase.findOne({
      where: { owner_id: ownerId, purchase_number: { [Op.in]: [cleanRef, upper] } },
      attributes: ["id", "purchase_number", "total_amount", "supplier_id", "status"],
    });
    if (purchase) {
      return res.json({
        success: true,
        data: {
          type: "purchase",
          id: purchase.id,
          reference: purchase.purchase_number,
          route: `/app/settings/inventory`,
          title: `Purchase ${purchase.purchase_number}`,
          record: purchase,
        },
      });
    }
  }

  // 2. Payment / Ledger Receipt: starts with "PAY" or "RCP"
  if (stamp === "P" || upper.startsWith("PAY") || upper.includes("PAY-") || upper.startsWith("RCP") || upper.includes("RCP-")) {
    const digits = ref.match(/\d+$/);
    // A P-number's digits are a date-time, not a row id.
    const numId = digits && !stamp ? Number(digits[0]) : null;
    const ledgerWhere: any = { owner_id: ownerId, entry_type: "credit" };
    if (numId) {
      ledgerWhere[Op.or] = [{ id: numId }, { reference_code: { [ILIKE]: cleanRef } }];
    } else {
      ledgerWhere.reference_code = { [ILIKE]: cleanRef };
    }
    const entry = await CustomerLedger.findOne({ where: ledgerWhere });
    if (entry) {
      return res.json({
        success: true,
        data: {
          type: "ledger",
          id: entry.id,
          reference: entry.reference_code || `PAY-${entry.id}`,
          route: `/app/ledger?customerId=${entry.customer_id}`,
          title: `Payment ${entry.reference_code || entry.id}`,
          record: entry,
        },
      });
    }
  }

  // 3. Product SKU lookup
  const product = await Product.findOne({
    where: { owner_id: ownerId, sku: { [ILIKE]: ref } },
    attributes: ["id", "name", "sku", "selling_price"],
  });
  if (product) {
    return res.json({
      success: true,
      data: {
        type: "product",
        id: product.id,
        reference: product.sku,
        route: `/app/products/${product.id}`,
        title: product.name,
        record: product,
      },
    });
  }

  // 4. Customer lookup (by phone, name, or CUST-ID)
  const custDigits = ref.match(/CUST[-_]?(\d+)/i);
  const custId = custDigits ? Number(custDigits[1]) : null;
  const customer = await Customer.findOne({
    where: {
      owner_id: ownerId,
      [Op.or]: [
        ...(custId ? [{ id: custId }] : []),
        { phone: ref },
        { name: { [ILIKE]: ref } },
      ],
    },
    attributes: ["id", "name", "phone"],
  });
  if (customer) {
    return res.json({
      success: true,
      data: {
        type: "customer",
        id: customer.id,
        reference: customer.name,
        route: `/app/customers/${customer.id}`,
        title: customer.name,
        record: customer,
      },
    });
  }

  // 5. Fallback: check Sale by partial match
  const fallbackSale = await Sale.findOne({
    where: { owner_id: ownerId, invoice_number: { [ILIKE]: `%${ref}%` } },
  });
  if (fallbackSale) {
    return res.json({
      success: true,
      data: {
        type: "sale",
        id: fallbackSale.id,
        reference: fallbackSale.invoice_number,
        route: `/app/sales/${fallbackSale.id}`,
        title: `Invoice ${fallbackSale.invoice_number}`,
        record: fallbackSale,
      },
    });
  }

  return res.status(404).json({ success: false, message: `No record matching reference "${ref}" was found.` });
}

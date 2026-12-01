import { Request, Response } from "express";
import { Op } from "sequelize";
import {
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
  Customer,
  CustomerLedger,
  Notification,
  Shop,
} from "../models";
import { streamBillPdf } from "../utils/pdf";
import { getPreference } from "../utils/messaging/engine";
import { normalizeWhatsAppNumber } from "../utils/messaging/whatsapp";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * GET /api/customer-portal/bills
 * Paginated bills (Sale) for this customer only.
 */
export async function listPortalBills(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;
    const { status, from, to, page = 1, limit = 20 } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const where: any = {
      customer_id: customerId,
      shop_id: shopId,
    };

    if (status && status !== "all") {
      where.status = status;
    }

    if (from || to) {
      where.invoice_date = {};
      if (from) where.invoice_date[Op.gte] = new Date(String(from));
      if (to) where.invoice_date[Op.lte] = new Date(String(to));
    }

    const { count, rows } = await Sale.findAndCountAll({
      where,
      limit: limitNum,
      offset,
      order: [["invoice_date", "DESC"], ["id", "DESC"]],
      include: [{ model: SaleItem, as: "items" }],
    });

    return res.json({
      success: true,
      data: rows,
      meta: {
        total: count,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(count / limitNum),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list bills" });
  }
}

/**
 * GET /api/customer-portal/bills/:id
 */
export async function getPortalBill(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;
    const billId = Number(req.params.id);

    const bill = await Sale.findOne({
      where: { id: billId, customer_id: customerId, shop_id: shopId },
      include: [
        { model: SaleItem, as: "items" },
        { model: CustomerLedger, as: "payments", required: false },
        { model: Shop, as: "shop", attributes: ["id", "name", "phone", "address", "email"] },
        { model: SaleReturn, as: "returns", include: [{ model: SaleReturnItem, as: "items" }], required: false },
      ],
    });

    if (!bill) {
      return res.status(404).json({ success: false, message: "Bill not found" });
    }

    return res.json({ success: true, data: bill });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load bill" });
  }
}

/**
 * POST /api/customer-portal/bills/:id/return-request
 * Allows a customer to submit a return request for one or more items on their invoice.
 * Body: { items: [{ saleItemId, quantity, reason? }], reason?: string }
 */
export async function requestPortalBillReturn(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;
    const billId = Number(req.params.id);
    const { items, reason } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Please select at least one item to return" });
    }

    const bill = await Sale.findOne({
      where: { id: billId, customer_id: customerId, shop_id: shopId },
      include: [
        { model: SaleItem, as: "items" },
        { model: Customer, as: "customer" },
      ],
    });

    if (!bill) {
      return res.status(404).json({ success: false, message: "Invoice not found" });
    }

    if (bill.status === "cancelled") {
      return res.status(400).json({ success: false, message: "Cannot return items on a cancelled invoice" });
    }

    if (bill.status === "returned") {
      return res.status(400).json({ success: false, message: "All items on this invoice have already been returned" });
    }

    const billItems = (bill as any).items as SaleItem[];
    const validatedItems: Array<{ name: string; quantity: number }> = [];

    for (const reqItem of items) {
      const line = billItems.find((bi) => Number(bi.id) === Number(reqItem.saleItemId));
      if (!line) {
        return res.status(400).json({ success: false, message: `Item #${reqItem.saleItemId} does not belong to this invoice` });
      }
      const qty = Number(reqItem.quantity);
      const available = line.quantity - line.returned_quantity;
      if (!qty || qty <= 0 || qty > available) {
        return res.status(400).json({
          success: false,
          message: `Invalid return quantity for ${line.product_name}. Maximum available to return: ${available}`,
        });
      }
      validatedItems.push({ name: line.product_name, quantity: qty });
    }

    const customerName = (bill as any).customer?.name || "Customer";
    const itemsSummary = validatedItems.map((vi) => `${vi.name} × ${vi.quantity}`).join(", ");
    const returnReason = String(reason || "").trim() || "Customer requested return";

    // Notify the shop owner
    await Notification.create({
      owner_id: bill.owner_id,
      shop_id: bill.shop_id,
      recipient_type: "owner",
      recipient_id: bill.owner_id,
      type: "return_requested",
      title: `Return Request: Invoice #${bill.invoice_number}`,
      message: `${customerName} requested return for ${itemsSummary}. Reason: ${returnReason}`,
      reference_type: "Sale",
      reference_id: bill.id,
      is_read: false,
    });

    return res.status(200).json({
      success: true,
      message: "Return request submitted successfully. Shop staff will review your request.",
      data: {
        invoiceNumber: bill.invoice_number,
        itemsCount: validatedItems.length,
        reason: returnReason,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to submit return request" });
  }
}

/**
 * GET /api/customer-portal/bills/:id/pdf
 */
export async function downloadPortalBillPdf(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;
    const billId = Number(req.params.id);

    const bill = await Sale.findOne({
      where: { id: billId, customer_id: customerId, shop_id: shopId },
      include: [
        { model: SaleItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop" },
        { model: CustomerLedger, as: "payments", required: false },
      ],
    });

    if (!bill) {
      return res.status(404).json({ success: false, message: "Bill not found" });
    }

    await streamBillPdf(res, bill);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to generate bill PDF" });
  }
}

/**
 * GET /api/customer-portal/ledger
 * Read-only statement of ledger entries with running balance.
 */
export async function listPortalLedger(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const { from, to, page = 1, limit = 50 } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
    const offset = (pageNum - 1) * limitNum;

    const where: any = { customer_id: customerId };

    if (from || to) {
      where.entry_date = {};
      if (from) where.entry_date[Op.gte] = new Date(String(from));
      if (to) where.entry_date[Op.lte] = new Date(String(to));
    }

    const { count, rows } = await CustomerLedger.findAndCountAll({
      where,
      limit: limitNum,
      offset,
      order: [["entry_date", "ASC"], ["id", "ASC"]],
    });

    return res.json({
      success: true,
      data: rows,
      meta: {
        total: count,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(count / limitNum),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list ledger" });
  }
}

/**
 * GET /api/customer-portal/ledger/summary
 * Current outstanding, last payment and last bill.
 */
export async function getPortalLedgerSummary(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;

    const customer = await Customer.findByPk(customerId);
    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer not found" });
    }

    const [lastPayment, lastBill] = await Promise.all([
      CustomerLedger.findOne({
        where: { customer_id: customerId, entry_type: "credit", status: "active" },
        order: [["entry_date", "DESC"], ["id", "DESC"]],
      }),
      Sale.findOne({
        where: { customer_id: customerId, shop_id: shopId },
        order: [["invoice_date", "DESC"], ["id", "DESC"]],
      }),
    ]);

    return res.json({
      success: true,
      data: {
        currentOutstanding: round2(Number(customer.current_balance || 0)),
        lastPaymentDate: lastPayment?.entry_date || null,
        lastPaymentAmount: lastPayment ? round2(Number(lastPayment.amount)) : 0,
        lastBillDate: lastBill?.invoice_date || null,
        lastBillNumber: lastBill?.invoice_number || null,
        lastBillAmount: lastBill ? round2(Number(lastBill.total_amount)) : 0,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load ledger summary" });
  }
}

/**
 * GET /api/customer-portal/payments
 */
export async function listPortalPayments(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;

    const entries = await CustomerLedger.findAll({
      where: { customer_id: customerId, shop_id: shopId, entry_type: "credit" },
      order: [["entry_date", "DESC"], ["id", "DESC"]],
      include: [{ model: Sale, as: "sale", attributes: ["id", "invoice_number"], required: false }],
    });

    const payments = entries.map((e: any) => ({
      id: e.id,
      amount: e.amount,
      method: e.payment_method || "cash",
      payment_date: e.entry_date,
      notes: e.notes || e.description,
      reference_code: e.reference_code,
      status: e.status === "reversed" ? "cancelled" : "completed",
      sale: e.sale,
    }));

    return res.json({ success: true, data: payments });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list payments" });
  }
}

/**
 * GET /api/customer-portal/notifications
 */
export async function listPortalNotifications(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const { unread, page = 1, limit = 20 } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const where: any = {
      recipient_type: "customer",
      recipient_id: customerId,
    };

    if (unread === "true") {
      where.is_read = false;
    }

    const { count, rows } = await Notification.findAndCountAll({
      where,
      limit: limitNum,
      offset,
      order: [["created_at", "DESC"]],
    });

    return res.json({
      success: true,
      data: rows,
      meta: {
        total: count,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(count / limitNum),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list notifications" });
  }
}

/**
 * GET /api/customer-portal/notifications/unread-count
 */
export async function getPortalUnreadCount(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const count = await Notification.count({
      where: {
        recipient_type: "customer",
        recipient_id: customerId,
        is_read: false,
      },
    });

    return res.json({ success: true, count });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to get unread count" });
  }
}

/**
 * PATCH /api/customer-portal/notifications/:id/read
 */
export async function markPortalNotificationRead(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const notifId = Number(req.params.id);

    const notif = await Notification.findOne({
      where: { id: notifId, recipient_type: "customer", recipient_id: customerId },
    });

    if (!notif) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    notif.is_read = true;
    await notif.save();

    return res.json({ success: true, message: "Marked as read", data: notif });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to update notification" });
  }
}

/**
 * POST /api/customer-portal/notifications/read-all
 */
export async function markAllPortalNotificationsRead(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;

    await Notification.update(
      { is_read: true },
      { where: { recipient_type: "customer", recipient_id: customerId, is_read: false } }
    );

    return res.json({ success: true, message: "All notifications marked as read" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to mark all as read" });
  }
}

/**
 * GET /api/customer-portal/me
 */
export async function getPortalProfile(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const shopId = req.customer!.shopId;

    const [customer, shop] = await Promise.all([
      Customer.findByPk(customerId),
      Shop.findByPk(shopId),
    ]);

    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer profile not found" });
    }

    return res.json({
      success: true,
      data: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.address,
        gstin: customer.gstin,
        whatsappNumber: (await getPreference(req.customer!.ownerId, customer.id, false))?.whatsapp_number || "",
        currentBalance: round2(Number(customer.current_balance || 0)),
        shop: shop
          ? {
              id: shop.id,
              name: shop.name,
              code: shop.code,
              phone: shop.phone,
              email: shop.email,
              address: shop.address,
            }
          : null,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load profile" });
  }
}

/**
 * PATCH /api/customer-portal/me
 * The customer edits their own details: name, email, address, GSTIN and WhatsApp number.
 * The login mobile number and the balance stay with the shop. An empty value clears an optional field.
 */
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function updatePortalProfile(req: Request, res: Response) {
  try {
    const { customerId, ownerId } = req.customer!;
    const b = req.body || {};

    const customer = await Customer.findByPk(customerId);
    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer not found" });
    }

    if (b.name !== undefined) {
      const name = String(b.name || "").replace(/\s+/g, " ").trim();
      if (name.length < 2) return res.status(400).json({ success: false, message: "Please enter your name" });
      if (name.length > 100) return res.status(400).json({ success: false, message: "Name is too long (max 100 letters)" });
      customer.name = name;
    }
    if (b.email !== undefined) {
      const email = String(b.email || "").trim().toLowerCase();
      if (email && !EMAIL_RE.test(email)) return res.status(400).json({ success: false, message: "Please enter a valid email address" });
      customer.email = email || null;
    }
    if (b.address !== undefined) {
      const address = String(b.address || "").trim();
      if (address.length > 500) return res.status(400).json({ success: false, message: "Address is too long" });
      customer.address = address || null;
    }
    if (b.gstin !== undefined) {
      const gstin = String(b.gstin || "").replace(/\s+/g, "").toUpperCase();
      if (gstin && !GSTIN_RE.test(gstin)) return res.status(400).json({ success: false, message: "GSTIN must be 15 characters, like 22AAAAA0000A1Z5" });
      customer.gstin = gstin || null;
    }

    let pref: any = null;
    if (b.whatsappNumber !== undefined) {
      const raw = String(b.whatsappNumber || "").trim();
      if (raw && !normalizeWhatsAppNumber(raw)) return res.status(400).json({ success: false, message: "WhatsApp number is not valid" });
      pref = await getPreference(ownerId, customerId);
      if (pref) await pref.update({ whatsapp_number: raw || null });
    }

    await customer.save();
    if (!pref) pref = await getPreference(ownerId, customerId, false);

    return res.json({
      success: true,
      message: "Profile updated successfully",
      data: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.address,
        gstin: customer.gstin,
        whatsappNumber: pref?.whatsapp_number || "",
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to update profile" });
  }
}

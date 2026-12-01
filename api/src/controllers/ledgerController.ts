import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { Customer, CustomerLedger, Shop, Notification, Owner } from "../models";
import { deleteKhataEntry, editKhataEntry } from "../utils/ledgerEdit";
import { ledgerEffect, recordCustomerPaymentTransaction, recordLedgerEntry } from "../utils/ledger";
import { saveImage, removeImage, InvalidImageError, StorageNotConfiguredError } from "../utils/mediaStorage";
import { logAudit } from "../utils/audit";
import { applyLedgerRepair, planLedgerRepair } from "../utils/ledgerRepair";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Full transaction history + running balance for one customer. */
export async function getCustomerLedger(req: Request, res: Response) {
  const customer = await Customer.findOne({
    where: { id: req.params.customerId, owner_id: req.auth!.ownerId },
  });
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });

  let targetShopId: number | undefined;
  if (req.auth!.isOwner) {
    if (req.query.allShops === "true") {
      targetShopId = undefined;
    } else {
      targetShopId = req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId || undefined;
    }
  } else {
    targetShopId = req.auth!.shopId || undefined;
  }

  const where: any = { owner_id: req.auth!.ownerId, customer_id: customer.id };
  if (targetShopId) where.shop_id = targetShopId;

  const entries = await CustomerLedger.findAll({
    where,
    include: [{ model: Shop, as: "shop", attributes: ["id", "name", "code"] }],
    order: [
      ["entry_date", "ASC"],
      ["id", "ASC"],
    ],
  });

  // Every row moves the balance (+1 owes more, -1 owes less). A reversed row
  // stays counted because its offsetting row is what cancels it; see ledgerEffect.
  const effect = (e: CustomerLedger) => ledgerEffect(e);
  const isOpeningEntry = (e: CustomerLedger) =>
    e.reference_type === "Opening_Balance" || Boolean(e.description?.toLowerCase().includes("opening"));

  const totalDebit = entries.filter((e) => effect(e) === 1).reduce((sum, e) => sum + Number(e.amount), 0);
  const totalCredit = entries.filter((e) => effect(e) === -1).reduce((sum, e) => sum + Number(e.amount), 0);

  const hasOpeningEntry = entries.some(isOpeningEntry);
  const openingOffset = hasOpeningEntry ? 0 : Number(customer.opening_balance) || 0;
  const calculatedBalance = round2(openingOffset + totalDebit - totalCredit);
  const shopBalance = calculatedBalance;

  // Statement summary: opening balance shown separately from bills/payments so the
  // four figures always satisfy  opening + debit - credit = current.
  const openingFromEntries = entries
    .filter((e) => isOpeningEntry(e) && effect(e) !== 0)
    .reduce((sum, e) => sum + effect(e) * Number(e.amount), 0);
  const openingBalance = round2(openingOffset + openingFromEntries);
  const summary = {
    openingBalance,
    totalDebit: round2(entries.filter((e) => effect(e) === 1 && !isOpeningEntry(e)).reduce((sum, e) => sum + Number(e.amount), 0)),
    totalCredit: round2(entries.filter((e) => effect(e) === -1 && !isOpeningEntry(e)).reduce((sum, e) => sum + Number(e.amount), 0)),
    currentBalance: calculatedBalance,
  };

  // Running balance recomputed from the entries in this view (chronological order).
  let running = openingOffset;
  const entriesWithBalance = entries.map((e) => {
    running = round2(running + effect(e) * Number(e.amount));
    return { ...e.toJSON(), running_balance: running, affects_balance: effect(e) !== 0 };
  });

  // Auto-reconcile customer.current_balance only from the complete (all-shop) ledger.
  // A shop-scoped view sees just part of the history and must never overwrite it.
  if (!targetShopId && Math.abs(Number(customer.current_balance) - calculatedBalance) > 0.01) {
    customer.current_balance = calculatedBalance;
    await customer.save().catch(() => {});
  }

  return res.json({
    success: true,
    data: {
      customer,
      currentBalance: calculatedBalance,
      shopBalance,
      isShopScoped: !!targetShopId,
      scopedShopId: targetShopId ?? null,
      totalDebit: round2(totalDebit),
      totalCredit: round2(totalCredit),
      summary,
      entries: entriesWithBalance,
    },
  });
}

/**
 * Owner-only: restore ledger entries for bills that have none.
 * POST /api/ledger/repair            -> dry run, lists what would be added
 * POST /api/ledger/repair {apply:true} -> writes the entries
 */
export async function repairLedger(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  if (req.body?.apply !== true) {
    const plan = await planLedgerRepair(ownerId);
    return res.json({
      success: true,
      dryRun: true,
      entriesToAdd: plan.reduce((n, c) => n + c.entries.length, 0),
      customers: plan,
    });
  }

  const { applied, skipped } = await applyLedgerRepair({ ownerId, actorType: "owner", actorId: ownerId });
  await logAudit({
    req,
    module: "ledger",
    action: "repair",
    entityType: "CustomerLedger",
    details: {
      applied: applied.map((c) => ({ customerId: c.customerId, entries: c.entries.length, balanceAfter: c.balanceAfter })),
      skipped: skipped.map((c) => ({ customerId: c.customerId, balanceAfter: c.balanceAfter, dueOnBills: c.dueOnBills })),
    },
  });
  return res.json({ success: true, dryRun: false, applied, skipped });
}

/** Overview: every customer with an outstanding balance, for a collections view. */
export async function listOutstandingBalances(req: Request, res: Response) {
  const customers = await Customer.findAll({
    where: { owner_id: req.auth!.ownerId },
    order: [["current_balance", "DESC"]],
  });

  const outstanding = customers.filter((c) => Number(c.current_balance) !== 0);
  return res.json({ success: true, data: outstanding });
}

/**
 * Record a payment (credit entry) directly on the customer's ledger.
 * This is the primary single-ledger payment entry point.
 */
export async function recordLedgerPayment(req: Request, res: Response) {
  const {
    customerId,
    amount,
    paymentMethod,
    method,
    notes,
    referenceCode,
    transactionId,
    saleId,
    paymentDate,
    entryDate,
    invoiceNumber,
    billNumber,
    invoice_number,
    allowAdvance,
  } = req.body;
  const ownerId = req.auth!.ownerId;
  const shopId = req.body.shopId ? Number(req.body.shopId) : (req.auth!.shopId || 1);
  const actorType = req.auth!.isOwner ? "owner" : "employee";
  const actorId = req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || 1);

  const numAmount = Number(amount);
  if (!numAmount || numAmount <= 0) {
    return res.status(400).json({ success: false, message: "Valid payment amount is required" });
  }

  let cleanMethod = String(paymentMethod || method || "cash").toLowerCase().trim();
  if (cleanMethod === "online") cleanMethod = "upi";
  const idempotencyKey =
    String(req.headers["x-idempotency-key"] || req.body.idempotencyKey || req.body.clientRequestId || "").trim() || null;
  const resolvedDate = paymentDate || entryDate ? new Date(paymentDate || entryDate) : new Date();

  try {
    const result = await recordCustomerPaymentTransaction({
      ownerId,
      shopId,
      customerId: customerId || req.params.customerId ? Number(customerId || req.params.customerId) : null,
      saleId: saleId ? Number(saleId) : null,
      invoiceNumber: invoiceNumber || billNumber || invoice_number || null,
      amount: numAmount,
      paymentMethod: cleanMethod,
      referenceCode: referenceCode || transactionId || null,
      idempotencyKey,
      notes: notes || "Payment received",
      paymentDate: resolvedDate,
      actorType,
      actorId,
      isOwner: req.auth!.isOwner,
      allowAdvance: Boolean(allowAdvance),
    });

    if (!result.idempotent) {
      await logAudit({
        req,
        module: "ledger",
        action: "payment",
        entityType: "CustomerLedger",
        entityId: result.entry.id,
        details: { amount: numAmount, method: cleanMethod, customerId: result.customer.id, saleId: result.sale?.id ?? null },
      });

      try {
        await Notification.create({
          owner_id: ownerId,
          shop_id: shopId,
          recipient_type: "owner",
          recipient_id: ownerId,
          type: "payment_received",
          title: `Payment Received: ₹${numAmount}`,
          message: `₹${numAmount} received via ${cleanMethod.toUpperCase()} from ${result.customer.name}.`,
          reference_type: "CustomerLedger",
          reference_id: result.entry.id,
          is_read: false,
        });
      } catch (_) {}
    }

    return res.status(result.idempotent ? 200 : 201).json({
      success: true,
      idempotent: result.idempotent,
      data: result.entry,
      sale: result.sale,
      updatedSales: result.updatedSales,
      currentBalance: Number(result.customer.current_balance),
      message: result.idempotent
        ? "Payment already recorded (idempotent)"
        : `Payment of ₹${numAmount} successfully recorded in customer ledger`,
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
}

/**
 * Quick khata entry from the customer ledger: "received" (customer paid you,
 * same as a ledger payment) or "give" (you gave the customer money/goods on
 * credit, raises what they owe). Amount, notes, date and an optional photo.
 * Body is multipart (photo field "photo") or JSON.
 */
export async function recordQuickLedgerEntry(req: Request, res: Response) {
  const type = String(req.body.type || "").toLowerCase();
  if (type !== "received" && type !== "give") {
    return res.status(400).json({ success: false, message: "Choose Received or Give" });
  }
  const amount = Math.round(Number(req.body.amount) * 100) / 100;
  if (!amount || amount <= 0) {
    return res.status(400).json({ success: false, message: "Enter an amount above 0" });
  }
  const customerId = Number(req.params.customerId);
  const ownerId = req.auth!.ownerId;
  const shopId = req.body.shopId ? Number(req.body.shopId) : (req.auth!.shopId || 1);
  const actorType = req.auth!.isOwner ? "owner" : "employee";
  const actorId = req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || 1);
  const notes = String(req.body.notes || "").trim().slice(0, 1000) || null;
  const date = req.body.date ? new Date(String(req.body.date)) : new Date();
  if (isNaN(date.getTime())) {
    return res.status(400).json({ success: false, message: "Date is not valid" });
  }

  const customer = await Customer.findOne({ where: { id: customerId, owner_id: ownerId } });
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });

  // Store the photo first; if saving the entry fails it is removed again.
  let photoUrl: string | null = null;
  const file = (req as any).file as Express.Multer.File | undefined;
  if (file) {
    try {
      photoUrl = await saveImage(file, `owners/${ownerId}/ledger/${customerId}`);
    } catch (err: any) {
      const status = err instanceof InvalidImageError ? 400 : err instanceof StorageNotConfiguredError ? 503 : 500;
      return res.status(status).json({ success: false, message: err.message || "Photo could not be saved" });
    }
  }

  try {
    let entry: CustomerLedger;
    if (type === "received") {
      const result = await recordCustomerPaymentTransaction({
        ownerId,
        shopId,
        customerId,
        amount,
        paymentMethod: String(req.body.method || "cash").toLowerCase(),
        idempotencyKey: String(req.headers["x-idempotency-key"] || req.body.idempotencyKey || "").trim() || null,
        notes: notes || "Payment received",
        paymentDate: date,
        actorType,
        actorId,
        isOwner: req.auth!.isOwner,
        allowAdvance: true,
      });
      entry = result.entry;
      if (photoUrl && !result.idempotent) {
        entry.attachment_url = photoUrl;
        await entry.save();
      } else if (photoUrl) {
        await removeImage(photoUrl);
      }
    } else {
      const result = await recordLedgerEntry({
        ownerId,
        shopId,
        customerId,
        entryType: "debit",
        amount,
        referenceType: "ManualGive",
        description: notes ? `Given: ${notes}`.slice(0, 255) : "Given",
        notes: notes ?? undefined,
        entryDate: date,
        actorType,
        actorId,
      });
      entry = result.entry;
      if (photoUrl) {
        entry.attachment_url = photoUrl;
        await entry.save();
      }
    }

    await logAudit({
      req,
      module: "ledger",
      action: type === "received" ? "payment" : "give",
      entityType: "CustomerLedger",
      entityId: entry.id,
      details: { amount, customerId, photo: Boolean(photoUrl) },
    });

    const fresh = await Customer.findByPk(customerId);
    return res.status(201).json({
      success: true,
      data: entry,
      currentBalance: Number(fresh?.current_balance ?? 0),
      message: type === "received" ? `Received ₹${amount}` : `Gave ₹${amount}`,
    });
  } catch (err: any) {
    if (photoUrl) await removeImage(photoUrl).catch(() => undefined);
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
}

/** Removes the photo from a Received / Give entry (a wrong photo was added). */
export async function removeLedgerEntryPhoto(req: Request, res: Response) {
  const entry = await CustomerLedger.findOne({
    where: { id: Number(req.params.entryId), owner_id: req.auth!.ownerId },
  });
  if (!entry) return res.status(404).json({ success: false, message: "Entry not found" });
  const oldUrl = entry.attachment_url;
  if (!oldUrl) return res.json({ success: true, message: "No photo on this entry" });

  entry.attachment_url = null;
  await entry.save();
  await removeImage(oldUrl).catch(() => undefined);
  await logAudit({ req, module: "ledger", action: "remove_photo", entityType: "CustomerLedger", entityId: entry.id });
  return res.json({ success: true, message: "Photo removed" });
}

/** Edit a Received / Give entry: amount, notes and/or date. */
export async function editLedgerEntry(req: Request, res: Response) {
  const body = req.body || {};
  let date: Date | undefined;
  if (body.date) {
    date = new Date(String(body.date));
    if (isNaN(date.getTime())) return res.status(400).json({ success: false, message: "Date is not valid" });
  }
  try {
    const entry = await editKhataEntry({
      entryId: Number(req.params.entryId),
      ownerId: req.auth!.ownerId,
      amount: body.amount !== undefined && body.amount !== "" ? Number(body.amount) : undefined,
      notes: body.notes !== undefined ? String(body.notes).trim().slice(0, 1000) || null : undefined,
      date,
      actorType: req.auth!.isOwner ? "owner" : "employee",
      actorId: req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || 1),
    });
    await logAudit({
      req, module: "ledger", action: "edit_entry", entityType: "CustomerLedger", entityId: Number(req.params.entryId),
      details: { newEntryId: entry.id, amount: body.amount ?? null, date: body.date ?? null },
    });
    const customer = await Customer.findByPk(entry.customer_id);
    return res.json({ success: true, data: entry, currentBalance: Number(customer?.current_balance ?? 0), message: "Entry updated" });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
}

/** Failed password tries per owner, to slow down guessing (in memory, 15 min window). */
const deleteTries = new Map<number, { count: number; since: number }>();

/** Owner-only delete of a Received / Give entry; the owner password is required. */
export async function deleteLedgerEntry(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const password = String(req.body?.password || "");
  if (!password) return res.status(400).json({ success: false, message: "Enter your password to delete" });

  const now = Date.now();
  const tries = deleteTries.get(ownerId);
  if (tries && now - tries.since < 15 * 60 * 1000 && tries.count >= 5) {
    return res.status(429).json({ success: false, message: "Too many wrong passwords. Try again in 15 minutes." });
  }
  const owner = await Owner.findByPk(ownerId);
  if (!owner || !(await bcrypt.compare(password, owner.password))) {
    const fresh = !tries || now - tries.since >= 15 * 60 * 1000;
    deleteTries.set(ownerId, { count: fresh ? 1 : tries!.count + 1, since: fresh ? now : tries!.since });
    return res.status(403).json({ success: false, message: "Wrong password" });
  }
  deleteTries.delete(ownerId);

  try {
    const entry = await deleteKhataEntry({ entryId: Number(req.params.entryId), ownerId, actorType: "owner", actorId: ownerId });
    await logAudit({
      req, module: "ledger", action: "delete_entry", entityType: "CustomerLedger", entityId: Number(entry.id),
      details: { amount: Number(entry.amount), type: entry.reference_type, customerId: entry.customer_id },
    });
    const customer = await Customer.findByPk(entry.customer_id);
    return res.json({ success: true, currentBalance: Number(customer?.current_balance ?? 0), message: "Entry deleted" });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
}

import { Request, Response } from "express";
import { onInvoiceCreated, onPaymentReceived } from "../utils/messaging/hooks";
import { isPosVisible, visibilityColumnReady } from "../utils/productVisibility";
import { Op } from "sequelize";
import {
  sequelize,
  Sale,
  SaleItem,
  Product,
  Customer,
  CustomerLedger,
  SaleReturn,
  SaleReturnItem,
  Shop,
  StatusHistory,
  Notification,
  ProductStock,
  Order,
  OrderStatusHistory,
  CashRegisterSession,
} from "../models";
import { PAYMENT_METHODS, PaymentMethod, computeBillPaymentStatus } from "../models/Sale";
import { normalizePaymentMethodCode, formatPaymentMethodLabel } from "../constants/paymentStatus";
import { recordStockMovement } from "../utils/inventory";
import { nextPaymentCode, recordCustomerPaymentTransaction, recordLedgerEntry, reverseLedgerEntry } from "../utils/ledger";
import { nextInvoiceNumber } from "../utils/invoice";
import { logAudit } from "../utils/audit";
import { streamBillPdf, generateBillPdfBuffer } from "../utils/pdf";
import { sendBillEmail, sendPaymentReceiptEmail } from "../utils/mailer";
import { ILIKE } from "../utils/dbLike";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function actorFromReq(req: Request) {
  return {
    actorType: (req.auth!.isOwner ? "owner" : "employee") as "owner" | "employee",
    actorId: req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!,
  };
}

const saleIncludes = [
  { model: SaleItem, as: "items" },
  { model: Customer, as: "customer" },
  { model: Shop, as: "shop" },
  { model: CustomerLedger, as: "payments", required: false },
  { model: SaleReturn, as: "returns", include: [{ model: SaleReturnItem, as: "items" }] },
];

/**
 * SALES FLOW: Customer -> Shop -> Product -> Cart -> Discount -> Tax
 * -> Payment -> Bill -> Inventory Update -> Ledger Update.
 *
 * Body:
 * {
 *   customerId?: number,                 // existing customer
 *   customer?: { name, phone?, email?, address? },  // OR create inline
 *   items: [{ productId, quantity, rate?, discountPercent?, taxPercent? }],
 *   billDiscount?: number,               // additional flat discount applied on top of line discounts
 *   paymentMethod: "cash"|"upi"|"bank_transfer"|"card"|"cheque"|"other",
 *   paidAmount?: number,                 // amount received now (0 = fully on credit, unless isEmi)
 *   transactionId?: string,
 *   notes?: string,
 *   isEmi?: boolean,
 *   emi?: { downPayment, numberOfInstallments, interestPercent?, lateFeePercent?, startDate? }
 * }
 *
 * Everything below runs inside ONE DB transaction: if inventory is
 * insufficient for any line, or anything else fails, nothing is
 * written — bill, stock, and ledger can never end up out of sync.
 */
export async function createSale(req: Request, res: Response) {
  const {
    customerId,
    customer: newCustomerInput,
    items,
    billDiscount,
    paymentMethod,
    paidAmount,
    transactionId,
    notes,
    isEmi,
    emi,
  } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: "items must be a non-empty array" });
  }

  // Normalize payment method to supported backend enum
  const rawMethod = String(paymentMethod || "cash").trim().toLowerCase();
  const isUnpaidMethod =
    rawMethod.includes("unpaid") ||
    rawMethod.includes("credit") ||
    rawMethod.includes("udhaar") ||
    rawMethod.includes("due");

  const normalizedPaymentMethod: PaymentMethod = (
    PAYMENT_METHODS.includes(rawMethod as any)
      ? rawMethod
      : isUnpaidMethod
      ? "other"
      : rawMethod.includes("upi") || rawMethod.includes("gpay") || rawMethod.includes("phonepe") || rawMethod.includes("paytm")
      ? "upi"
      : rawMethod.includes("card")
      ? "card"
      : rawMethod.includes("bank") || rawMethod.includes("transfer") || rawMethod.includes("neft") || rawMethod.includes("rtgs")
      ? "bank_transfer"
      : rawMethod.includes("cheque")
      ? "cheque"
      : "cash"
  ) as PaymentMethod;

  const effectivePaidAmount = isUnpaidMethod && (paidAmount === undefined || paidAmount === null || paidAmount === "")
    ? 0
    : paidAmount;

  if (!customerId && !newCustomerInput?.name) {
    return res.status(400).json({ success: false, message: "customerId or customer.name is required" });
  }
  if (isEmi && (!emi || !emi.numberOfInstallments || Number(emi.numberOfInstallments) < 1)) {
    return res.status(400).json({ success: false, message: "emi.numberOfInstallments is required when isEmi is true" });
  }

  const ownerId = req.auth!.ownerId;
  let shopId: number = req.auth!.shopId!;
  if (!shopId && req.body.shopId) {
    shopId = Number(req.body.shopId);
  }
  if (!shopId) {
    const firstShop = await Shop.findOne({ where: { owner_id: ownerId, status: "active" }, order: [["id", "ASC"]] });
    shopId = firstShop ? firstShop.id : 1;
  }
  const { actorType, actorId } = actorFromReq(req);

  // Idempotency protection against duplicate requests
  const clientRequestId = String(req.headers["x-idempotency-key"] || req.body.clientRequestId || req.body.idempotencyKey || "").trim();
  if (clientRequestId) {
    const existingSale = await Sale.findOne({
      where: {
        owner_id: ownerId,
        [Op.or]: [
          { client_request_id: clientRequestId },
          { notes: { [Op.like]: `%[req:${clientRequestId}]%` } },
        ],
      },
      include: saleIncludes,
    });
    if (existingSale) {
      return res.status(200).json({ success: true, idempotent: true, data: existingSale, message: "Sale already processed (idempotent)" });
    }
  }

  try {
    const result = await sequelize.transaction(async (t) => {
      // 0. Load applicable Shop and Shop Settings
      const shop = await Shop.findOne({ where: { id: shopId, owner_id: ownerId }, transaction: t });
      if (!shop) throw Object.assign(new Error("Shop not found"), { status: 404 });
      const shopSettings = (shop.settings || {}) as Record<string, any>;
      const pricesIncludeTax = Boolean(shopSettings.pricesIncludeTax);
      const allowNegativeStock = shopSettings.allowNegativeStock !== undefined ? Boolean(shopSettings.allowNegativeStock) : true;
      const enableCredit = shopSettings.enableCredit !== false || shopSettings.enableCustomerCredit === true;

      // 1. Customer
      let customer: Customer;
      if (customerId) {
        const found = await Customer.findOne({ where: { id: customerId, owner_id: ownerId }, transaction: t });
        if (!found) throw Object.assign(new Error("Customer not found"), { status: 404 });
        customer = found;
      } else {
        customer = await Customer.create(
          {
            owner_id: ownerId,
            name: newCustomerInput.name,
            phone: newCustomerInput.phone ?? null,
            email: newCustomerInput.email ?? null,
            address: newCustomerInput.address ?? null,
          },
          { transaction: t }
        );
      }

      // 2. Price the cart (Product -> Cart -> Discount -> Tax)
      let subtotal = 0;
      let totalDiscount = 0;
      let totalTax = 0;
      let grandTotal = 0;
      const pricedItems: any[] = [];

      for (const raw of items) {
        const rawProductId = raw.productId ?? raw.product_id;
        const rawQuantity = raw.quantity ?? raw.qty;
        if (!rawProductId || !rawQuantity || Number(rawQuantity) <= 0) {
          throw Object.assign(new Error("Each item needs a valid productId and positive quantity"), { status: 400 });
        }
        let product = await Product.findOne({ where: { id: rawProductId, owner_id: ownerId }, transaction: t });
        if (!product && raw.sku) {
          product = await Product.findOne({ where: { sku: String(raw.sku).trim(), owner_id: ownerId }, transaction: t });
        }
        if (!product && (raw.name || raw.desc || raw.product_name)) {
          const searchName = String(raw.name || raw.desc || raw.product_name).trim();
          product = await Product.findOne({ where: { name: searchName, owner_id: ownerId }, transaction: t });
        }
        if (!product) throw Object.assign(new Error(`Product "${rawProductId}" not found`), { status: 404 });
        // Counter (POS) sales only offer products visible in POS. Bills converted
        // from an online order (orderId) keep the items the customer ordered.
        if (!req.body.orderId && visibilityColumnReady() && !isPosVisible(product)) {
          throw Object.assign(new Error(`"${product.name}" is not available in POS billing`), { status: 400 });
        }
        if (product.status === "inactive") {
          product.status = "active";
          await product.save({ transaction: t });
        }

        const qty = Math.max(1, Math.floor(Number(rawQuantity)));
        const rate = raw.rate !== undefined ? Number(raw.rate) : (raw.unitPrice !== undefined ? Number(raw.unitPrice) : Number(product.selling_price));
        const discountPercent = raw.discountPercent !== undefined ? Number(raw.discountPercent) : (raw.discount_percent !== undefined ? Number(raw.discount_percent) : (Number(product.discount) || 0));
        const shopDefaultGst = shopSettings.defaultGstRate !== undefined && shopSettings.defaultGstRate !== null ? Number(shopSettings.defaultGstRate) : 0;
        const taxPercent = raw.taxPercent !== undefined
          ? Number(raw.taxPercent)
          : (raw.tax_percent !== undefined
            ? Number(raw.tax_percent)
            : (shopDefaultGst > 0 ? (Number(product.tax_percent) || shopDefaultGst) : 0));

        let lineSubtotal = 0;
        let lineDiscountAmount = 0;
        let lineTaxAmount = 0;
        let lineTotal = 0;

        if (pricesIncludeTax) {
          // Tax-inclusive pricing: unit rate already includes GST
          lineSubtotal = round2(rate * qty);
          lineDiscountAmount = round2((lineSubtotal * discountPercent) / 100);
          lineTotal = round2(lineSubtotal - lineDiscountAmount);
          const taxableAmount = taxPercent > 0 ? round2(lineTotal / (1 + taxPercent / 100)) : lineTotal;
          lineTaxAmount = round2(lineTotal - taxableAmount);
        } else {
          // Tax-exclusive pricing: GST is calculated on taxable amount and added on top
          lineSubtotal = round2(rate * qty);
          lineDiscountAmount = round2((lineSubtotal * discountPercent) / 100);
          const taxableAmount = round2(lineSubtotal - lineDiscountAmount);
          lineTaxAmount = round2((taxableAmount * taxPercent) / 100);
          lineTotal = round2(taxableAmount + lineTaxAmount);
        }

        // Validate stock if shop settings restrict negative stock
        if (!allowNegativeStock) {
          const stockRow = await ProductStock.findOne({
            where: { product_id: product.id, shop_id: shopId },
            transaction: t,
          });
          const currentStock = stockRow ? stockRow.current_stock : 0;
          if (currentStock < qty) {
            throw Object.assign(
              new Error(`Insufficient stock for "${product.name}". Available stock: ${currentStock}, Requested quantity: ${qty}. Selling beyond stock is restricted by shop settings.`),
              { status: 400 }
            );
          }
        }

        subtotal = round2(subtotal + lineSubtotal);
        totalDiscount = round2(totalDiscount + lineDiscountAmount);
        totalTax = round2(totalTax + lineTaxAmount);
        grandTotal = round2(grandTotal + lineTotal);

        pricedItems.push({
          product,
          quantity: qty,
          rate,
          discountPercent,
          discountAmount: lineDiscountAmount,
          taxPercent,
          taxAmount: lineTaxAmount,
          totalAmount: lineTotal,
        });
      }

      const rawDiscount = billDiscount !== undefined ? billDiscount : (req.body.overallDiscount ?? 0);
      const extraDiscount = round2(Number(rawDiscount) || 0);
      totalDiscount = round2(totalDiscount + extraDiscount);
      const totalAmount = Math.max(0, round2(grandTotal - extraDiscount));

      // Overpayment check
      if (effectivePaidAmount !== undefined && Number(effectivePaidAmount) > totalAmount) {
        throw Object.assign(
          new Error(`Overpayment is not allowed. Paid amount (₹${Number(effectivePaidAmount)}) cannot exceed grand total (₹${totalAmount}).`),
          { status: 400 }
        );
      }

      // 3. EMI split (down payment now, rest financed) vs regular partial payment
      let downPayment = 0;
      if (isEmi) {
        downPayment = round2(Number(emi.downPayment) || 0);
        if (downPayment < 0 || downPayment > totalAmount) {
          throw Object.assign(new Error("emi.downPayment must be between 0 and the total amount"), { status: 400 });
        }
      }
      const initialPaid = isEmi ? downPayment : round2(Math.min(Number(effectivePaidAmount) || 0, totalAmount));
      const dueAmount = round2(totalAmount - initialPaid);

      if (!enableCredit && dueAmount > 0) {
        throw Object.assign(
          new Error("Customer credit is disabled in shop settings. Full payment is required."),
          { status: 400 }
        );
      }

      let status: Sale["status"] = "unpaid";
      if (initialPaid >= totalAmount && totalAmount > 0) status = "paid";
      else if (initialPaid > 0) status = "partially_paid";
      const paymentStatus = computeBillPaymentStatus(totalAmount, initialPaid, status);

      // 4. Invoice number + Sale header
      const invoiceNumber = await nextInvoiceNumber({ ownerId, shopId, transaction: t });
      const finalNotes = [
        notes,
        isUnpaidMethod ? "[Payment: Unpaid (Credit / Udhaar)]" : null,
        clientRequestId ? `[req:${clientRequestId}]` : null,
      ].filter(Boolean).join(" ");

      const sale = await Sale.create(
        {
          owner_id: ownerId,
          shop_id: shopId,
          customer_id: customer.id,
          order_id: req.body.orderId ? Number(req.body.orderId) : null,
          invoice_number: invoiceNumber,
          invoice_date: new Date(),
          subtotal,
          discount_amount: totalDiscount,
          tax_amount: totalTax,
          total_amount: totalAmount,
          paid_amount: initialPaid,
          due_amount: dueAmount,
          payment_method: normalizedPaymentMethod,
          is_emi: Boolean(isEmi),
          status,
          payment_status: paymentStatus,
          notes: finalNotes || null,
          client_request_id: clientRequestId || null,
          actor_type: actorType,
          actor_id: actorId,
        },
        { transaction: t }
      );

      // 5. Sale items + Inventory Update (one stock movement per line)
      for (const pi of pricedItems) {
        await SaleItem.create(
          {
            sale_id: sale.id,
            product_id: pi.product.id,
            product_name: pi.product.name,
            sku: pi.product.sku,
            quantity: pi.quantity,
            rate: pi.rate,
            discount_percent: pi.discountPercent,
            discount_amount: pi.discountAmount,
            tax_percent: pi.taxPercent,
            tax_amount: pi.taxAmount,
            total_amount: pi.totalAmount,
          },
          { transaction: t }
        );

        await recordStockMovement({
          ownerId,
          shopId,
          productId: pi.product.id,
          type: "sale",
          quantity: pi.quantity,
          actorType,
          actorId,
          referenceType: "Sale",
          referenceId: sale.id,
          notes: `Sale ${invoiceNumber}`,
          allowNegative: allowNegativeStock,
          externalTransaction: t,
        });
      }

      // 6. Ledger Update — the sale always posts a debit for the full amount
      await recordLedgerEntry({
        ownerId,
        shopId,
        customerId: customer.id,
        saleId: sale.id,
        entryType: "debit",
        amount: totalAmount,
        referenceType: "Sale",
        referenceId: sale.id,
        idempotencyKey: clientRequestId ? `sale-debit:${clientRequestId}` : undefined,
        description: `Sale ${invoiceNumber}`,
        actorType,
        actorId,
        entryDate: sale.invoice_date,
        externalTransaction: t,
      });

      // 7. Single Ledger Architecture: Payment received now is recorded directly into customer ledger
      if (initialPaid > 0) {
        const receiptCode = transactionId ? String(transactionId).trim() : await nextPaymentCode(ownerId, t);
        await recordLedgerEntry({
          ownerId,
          shopId,
          customerId: customer.id,
          saleId: sale.id,
          entryType: "credit",
          amount: initialPaid,
          referenceType: "SalePayment",
          referenceId: sale.id,
          referenceCode: receiptCode,
          idempotencyKey: clientRequestId ? `sale-credit:${clientRequestId}` : undefined,
          paymentMethod: normalizedPaymentMethod,
          description: isEmi ? `Down payment for ${invoiceNumber}` : `Payment for ${invoiceNumber}`,
          notes: transactionId ? `Txn: ${transactionId}` : null,
          actorType,
          actorId,
          externalTransaction: t,
        });
      }

      await logAudit({
        req,
        module: "sales",
        action: "create",
        entityType: "Sale",
        entityId: sale.id,
        details: { invoiceNumber, totalAmount, paidAmount: initialPaid, isEmi: Boolean(isEmi) },
        transaction: t,
      });

      // In-app notifications: bill created & low stock alerts
      try {
        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            recipient_type: "owner",
            recipient_id: ownerId,
            type: "bill_created",
            title: `New Bill: ${invoiceNumber}`,
            message: `Invoice #${invoiceNumber} for ₹${totalAmount} created for ${customer.name || customer.phone || "Walk-in"}.`,
            reference_type: "Sale",
            reference_id: sale.id,
            is_read: false,
          },
          { transaction: t }
        );

        if (customer && customer.id) {
          await Notification.create(
            {
              owner_id: ownerId,
              shop_id: shopId,
              recipient_type: "customer",
              recipient_id: customer.id,
              type: "bill_created",
              title: `New Bill: ${invoiceNumber}`,
              message: `Invoice #${invoiceNumber} for ₹${totalAmount} has been generated.`,
              reference_type: "Sale",
              reference_id: sale.id,
              is_read: false,
            },
            { transaction: t }
          );
        }

        for (const pi of pricedItems) {
          const minStock = Number(pi.product.min_stock || 0);
          if (minStock > 0) {
            const stock = await ProductStock.findOne({
              where: { product_id: pi.product.id, shop_id: shopId, owner_id: ownerId },
              transaction: t,
            });
            if (stock && Number(stock.current_stock) <= minStock) {
              await Notification.create(
                {
                  owner_id: ownerId,
                  shop_id: shopId,
                  recipient_type: "owner",
                  recipient_id: ownerId,
                  type: "low_stock",
                  title: `Low Stock: ${pi.product.name}`,
                  message: `${pi.product.name} (SKU: ${pi.product.sku || "N/A"}) has ${stock.current_stock} left (minimum: ${minStock}).`,
                  reference_type: "Product",
                  reference_id: pi.product.id,
                  is_read: false,
                },
                { transaction: t }
              );
            }
          }
        }
      } catch (notifErr) {
        console.error("Failed to record bill notification:", notifErr);
      }

      return sale.id;
    });

    const sale = await Sale.findByPk(result, { include: saleIncludes });

    // WhatsApp / Email automations (invoice generated, payment received)
    if (sale && sale.customer_id) {
      onInvoiceCreated(sale);
      if (Number(sale.paid_amount) > 0) {
        onPaymentReceived({
          ownerId,
          shopId: sale.shop_id,
          customerId: sale.customer_id,
          amount: Number(sale.paid_amount),
          saleId: sale.id,
          invoiceNumber: sale.invoice_number,
          balance: Number((sale as any).customer?.current_balance ?? sale.due_amount),
        });
      }
    }

    // Asynchronously dispatch bill email & payment receipt confirmation after DB commit
    if (sale && sale.customer_id) {
      setImmediate(async () => {
        try {
          const saleAny = sale as any;
          const itemSummaries = (saleAny.items || []).map((it: any) => ({
            productName: it.product_name,
            quantity: Number(it.quantity),
            rate: Number(it.rate),
            totalAmount: Number(it.total_amount),
          }));

          let pdfBuffer: Buffer | undefined;
          try {
            pdfBuffer = await generateBillPdfBuffer(sale.toJSON());
          } catch (pdfErr) {
            console.warn("Could not generate invoice PDF for email attachment:", pdfErr);
          }

          const targetEmail = req.body?.customerEmail || req.body?.email || req.body?.customer?.email || saleAny.customer?.email;

          if (targetEmail && saleAny.customer && !saleAny.customer.email) {
            saleAny.customer.email = targetEmail;
            await saleAny.customer.save().catch(() => {});
          }

          await sendBillEmail({
            ownerId,
            shopId,
            customerId: sale.customer_id,
            customerEmail: targetEmail,
            customerName: saleAny.customer?.name,
            invoiceNumber: sale.invoice_number,
            totalAmount: Number(sale.total_amount),
            paidAmount: Number(sale.paid_amount),
            dueAmount: Number(sale.due_amount),
            paymentStatus: sale.payment_status || sale.status,
            invoiceDate: sale.invoice_date,
            items: itemSummaries,
            pdfAttachment: pdfBuffer ? { filename: `${sale.invoice_number}.pdf`, content: pdfBuffer } : undefined,
          });

          if (Number(sale.paid_amount) > 0) {
            await sendPaymentReceiptEmail({
              ownerId,
              shopId,
              customerId: sale.customer_id,
              customerEmail: saleAny.customer?.email,
              customerName: saleAny.customer?.name,
              receiptCode: transactionId || undefined,
              amount: Number(sale.paid_amount),
              paymentMethod: sale.payment_method,
              paymentDate: sale.invoice_date,
              invoiceNumber: sale.invoice_number,
              currentBalance: Number(saleAny.customer?.current_balance ?? sale.due_amount),
            });
          }
        } catch (mailErr: any) {
          console.warn("[MAIL TRIGGER WARN] Failed to dispatch sale email triggers:", mailErr.message);
        }
      });
    }

    return res.status(201).json({ success: true, data: sale });
  } catch (err: any) {
    const pgCode = err?.original?.code || err?.parent?.code || err?.code;
    if ((pgCode === "23505" || err?.name === "SequelizeUniqueConstraintError") && clientRequestId) {
      const existingSale = await Sale.findOne({
        where: { owner_id: ownerId, client_request_id: clientRequestId },
        include: saleIncludes,
      });
      if (existingSale) {
        return res.status(200).json({ success: true, idempotent: true, data: existingSale, message: "Sale already processed (idempotent)" });
      }
    }
    const errMsg = err.errors ? err.errors.map((e: any) => `${e.path}: ${e.message}`).join(", ") : err.message;
    console.error("createSale error:", errMsg, err);
    return res.status(err.status || 500).json({ success: false, message: errMsg });
  }
}

export async function listSales(req: Request, res: Response) {
  const { customerId, status, from, to, isEmi, shopId: queryShopId, allShops } = req.query;
  const ownerId = req.auth!.ownerId;
  let targetShopId: number | undefined = req.auth!.shopId ?? undefined;

  if (req.auth!.isOwner) {
    if (allShops === "true") {
      targetShopId = undefined;
    } else if (queryShopId) {
      targetShopId = Number(queryShopId);
    }
  }

  const where: any = { owner_id: ownerId };
  if (targetShopId) where.shop_id = targetShopId;
  if (customerId) where.customer_id = customerId;
  if (status) where.status = status;
  if (isEmi !== undefined) where.is_emi = isEmi === "true";
  if (from || to) {
    where.invoice_date = {};
    if (from) where.invoice_date[Op.gte] = new Date(String(from));
    if (to) {
      const toDate = new Date(String(to));
      if (String(to).length <= 10) {
        toDate.setHours(23, 59, 59, 999);
      }
      where.invoice_date[Op.lte] = toDate;
    }
  }

  const sales = await Sale.findAll({
    where,
    include: [
      { model: Customer, as: "customer", attributes: ["id", "name", "phone", "shop_name", "address"] },
      { model: Shop, as: "shop", attributes: ["id", "name", "code"] },
      { model: SaleItem, as: "items" },
    ],
    order: [["created_at", "DESC"]],
    limit: Number(req.query.limit) || 100,
  });

  return res.json({ success: true, data: sales });
}

export function buildSaleLookupConditions(param: string | number): any[] {
  const rawParam = String(param || "").trim();
  const cleanParam = rawParam.replace(/^[#\s]+/, "").trim();
  const isNumeric = /^\d+$/.test(cleanParam);
  const numPart = cleanParam.replace(/[^0-9]/g, "");

  const variants = new Set<string>();
  if (rawParam) variants.add(rawParam);
  if (cleanParam) variants.add(cleanParam);
  if (cleanParam.startsWith("INV-")) variants.add(cleanParam.replace("INV-", "INV"));
  if (cleanParam.startsWith("INV")) variants.add(cleanParam.replace("INV", "INV-"));
  if (numPart) {
    variants.add(`INV${numPart}`);
    variants.add(`INV-${numPart}`);
    variants.add(`INV${numPart.padStart(6, "0")}`);
    variants.add(`INV-${numPart.padStart(6, "0")}`);
  }

  const orList: any[] = Array.from(variants).map((v) => ({ invoice_number: { [ILIKE]: v } }));
  if (numPart) {
    orList.push({ invoice_number: { [ILIKE]: `%${numPart}%` } });
  }
  if (isNumeric && Number(cleanParam) < 1000000000) {
    orList.push({ id: Number(cleanParam) });
  }
  return orList;
}

export async function getSale(req: Request, res: Response) {
  const param = String(req.params.saleId).trim();
  const orList = buildSaleLookupConditions(param);
  const where: any = { owner_id: req.auth!.ownerId, [Op.or]: orList };

  if (!req.auth!.isOwner) {
    where.shop_id = req.auth!.shopId;
  }
  const sale = await Sale.findOne({
    where,
    include: saleIncludes,
  });
  if (!sale) return res.status(404).json({ success: false, message: "Sale invoice not found" });

  return res.json({ success: true, data: sale });
}

/** Record a later (partial or final) payment against an existing sale's due balance. */
export async function recordSalePayment(req: Request, res: Response) {
  const { amount, method, paymentMethod, transactionId, referenceCode, referenceNumber, notes, paymentDate, allowAdvance, status: payAttemptStatus } = req.body;
  const cleanMethod = normalizePaymentMethodCode(method || paymentMethod || "cash") as PaymentMethod;

  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.shopId!;
  const { actorType, actorId } = actorFromReq(req);

  if (String(payAttemptStatus || "").toLowerCase() === "failed") {
    try {
      const targetSale = await Sale.findOne({
        where: { id: Number(req.params.saleId), owner_id: ownerId },
      });
      if (!targetSale) return res.status(404).json({ success: false, message: "Sale not found" });
      targetSale.payment_failed = Number(targetSale.paid_amount || 0) <= 0.01;
      targetSale.refund_pending = false;
      targetSale.payment_status = computeBillPaymentStatus(
        Number(targetSale.total_amount || 0),
        Number(targetSale.paid_amount || 0),
        targetSale.status,
        Number(targetSale.refunded_amount || 0),
        { failed: targetSale.payment_failed }
      );
      await targetSale.save();
      await StatusHistory.create({
        shop_id: targetSale.shop_id,
        entity_type: "bill",
        entity_id: targetSale.id,
        old_status: targetSale.payment_status,
        new_status: "FAILED",
        changed_by_id: actorId,
        changed_by_role: actorType,
        reason: notes || `Payment attempt failed (${formatPaymentMethodLabel(cleanMethod)})`,
      });
      const reloaded = await Sale.findByPk(targetSale.id, { include: saleIncludes });
      return res.json({ success: true, message: "Failed payment attempt recorded", data: { sale: reloaded } });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  if (!amount || Number(amount) <= 0) return res.status(400).json({ success: false, message: "amount must be positive" });
  const idempotencyKey =
    String(req.headers["x-idempotency-key"] || req.body.idempotencyKey || req.body.clientRequestId || "").trim() || null;

  try {
    const result = await recordCustomerPaymentTransaction({
      ownerId,
      shopId,
      saleId: Number(req.params.saleId),
      amount: Number(amount),
      paymentMethod: cleanMethod,
      referenceCode: referenceCode || referenceNumber || transactionId || null,
      idempotencyKey,
      notes: notes ?? null,
      paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
      actorType,
      actorId,
      isOwner: req.auth!.isOwner,
      allowAdvance: Boolean(allowAdvance),
      referenceType: "SalePayment",
    });

    if (!result.idempotent) {
      await logAudit({
        req,
        module: "billing",
        action: "payment",
        entityType: "Sale",
        entityId: Number(req.params.saleId),
        details: { amount: Number(result.entry.amount), method: cleanMethod, referenceCode: result.receiptCode },
      });
    }

    const reloadedSale = result.sale
      ? await Sale.findByPk(result.sale.id, { include: saleIncludes })
      : null;

    if (!result.idempotent) {
      onPaymentReceived({
        ownerId,
        shopId,
        customerId: Number((reloadedSale || result.sale)?.customer_id || (result.entry as any).customer_id),
        amount: Number(result.entry.amount),
        entryId: result.entry.id,
        saleId: (reloadedSale || result.sale)?.id,
        invoiceNumber: (reloadedSale || result.sale)?.invoice_number,
        balance: Number(result.entry.running_balance),
      });
    }

    return res.status(result.idempotent ? 200 : 201).json({
      success: true,
      idempotent: result.idempotent,
      message: result.idempotent ? "Payment already recorded (idempotent)" : "Payment recorded successfully",
      data: {
        id: result.entry.id,
        amount: Number(result.entry.amount),
        method: result.entry.payment_method || cleanMethod,
        payment_date: result.entry.entry_date,
        reference_code: result.receiptCode,
        running_balance: Number(result.entry.running_balance),
        sale: reloadedSale || result.sale,
      },
    });
  } catch (err: any) {
    const errMsg = err.errors ? err.errors.map((e: any) => `${e.path}: ${e.message}`).join(", ") : err.message;
    console.error("recordSalePayment error:", errMsg, err);
    return res.status(err.status || 500).json({ success: false, message: errMsg });
  }
}

/**
 * CANCELLATION: never deletes anything. Reverses each line's stock
 * (customer_return, net of anything already returned), closes out
 * the outstanding ledger debit, and flips status to "cancelled".
 * Payments already received stay on record — the customer ends up
 * with a shop-credit balance for that amount, which the owner can
 * settle with a separate refund Payment if cash actually changes hands.
 */
export async function cancelSale(req: Request, res: Response) {
  const { reason } = req.body;
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.shopId!;
  const { actorType, actorId } = actorFromReq(req);

  try {
    await sequelize.transaction(async (t) => {
      const where: any = { id: req.params.saleId, owner_id: ownerId };
      if (!req.auth!.isOwner) {
        where.shop_id = shopId;
      }
      const sale = await Sale.findOne({
        where,
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!sale) throw Object.assign(new Error("Sale not found"), { status: 404 });
      if (sale.status === "cancelled") throw Object.assign(new Error("Sale is already cancelled"), { status: 400 });

      const items = await SaleItem.findAll({ where: { sale_id: sale.id }, transaction: t });

      const targetShopId = sale.shop_id; // Stock and ledger stay with the original shop
      const oldStatus = sale.status;

      // 1. Restore stock with sale_reversal movement
      for (const item of items) {
        const outstandingQty = item.quantity - item.returned_quantity;
        if (outstandingQty > 0) {
          await recordStockMovement({
            ownerId,
            shopId: targetShopId,
            productId: item.product_id,
            type: "sale_reversal",
            quantity: outstandingQty,
            actorType,
            actorId,
            referenceType: "SaleCancellation",
            referenceId: sale.id,
            notes: `Cancelled sale ${sale.invoice_number}`,
            externalTransaction: t,
          });
        }
      }

      // 2. Reverse payments attached to this bill & post reversing ledger entries
      const attachedPayments = await CustomerLedger.findAll({
        where: {
          customer_id: sale.customer_id,
          reference_id: sale.id,
          entry_type: "credit",
          status: "active",
        },
        transaction: t,
      });

      for (const p of attachedPayments) {
        p.status = "reversed";
        await p.save({ transaction: t });

        await recordLedgerEntry({
          ownerId,
          shopId: targetShopId,
          customerId: sale.customer_id,
          entryType: "debit",
          amount: Number(p.amount),
          referenceType: "PaymentReversal",
          referenceId: p.id,
          description: `Payment reversal for cancelled bill ${sale.invoice_number}`,
          actorType,
          actorId,
          externalTransaction: t,
        });
      }

      // 3. Reverse the bill's debit in customer ledger (offsetting credit).
      // A ₹0 bill posted no debit, so there is nothing to reverse.
      if (Number(sale.total_amount) > 0) {
        await recordLedgerEntry({
          ownerId,
          shopId: targetShopId,
          customerId: sale.customer_id,
          entryType: "credit",
          amount: Number(sale.total_amount),
          referenceType: "SaleCancellation",
          referenceId: sale.id,
          description: `Cancellation of bill ${sale.invoice_number}`,
          actorType,
          actorId,
          externalTransaction: t,
        });
      }

      sale.due_amount = 0;
      sale.status = "cancelled";
      sale.payment_status = computeBillPaymentStatus(
        sale.total_amount,
        sale.paid_amount,
        "cancelled",
        Number(sale.refunded_amount || 0),
        { refundPending: Boolean(sale.refund_pending), failed: Boolean(sale.payment_failed) }
      );
      sale.cancel_reason = reason ?? null;
      await sale.save({ transaction: t });

      // 4. Record status change in status_history
      await StatusHistory.create(
        {
          shop_id: targetShopId,
          entity_type: "bill",
          entity_id: sale.id,
          old_status: oldStatus,
          new_status: "cancelled",
          changed_by_id: actorId,
          changed_by_role: actorType,
          reason: reason || "Bill cancelled",
        },
        { transaction: t }
      );

      await logAudit({ req, module: "sales", action: "cancel", entityType: "Sale", entityId: sale.id, details: { reason } });

      // In-app notification: bill cancelled
      try {
        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: targetShopId,
            recipient_type: "owner",
            recipient_id: ownerId,
            type: "sale_cancelled",
            title: `Bill Cancelled: ${sale.invoice_number}`,
            message: `Invoice #${sale.invoice_number} has been cancelled (${reason || "No reason specified"}). Stock restored.`,
            reference_type: "Sale",
            reference_id: sale.id,
            is_read: false,
          },
          { transaction: t }
        );

        if (sale.customer_id) {
          await Notification.create(
            {
              owner_id: ownerId,
              shop_id: targetShopId,
              recipient_type: "customer",
              recipient_id: sale.customer_id,
              type: "sale_cancelled",
              title: `Bill Cancelled: ${sale.invoice_number}`,
              message: `Invoice #${sale.invoice_number} has been cancelled (${reason || "No reason specified"}).`,
              reference_type: "Sale",
              reference_id: sale.id,
              is_read: false,
            },
            { transaction: t }
          );
        }
      } catch (notifErr) {
        console.error("Failed to record bill cancellation notification:", notifErr);
      }
    });

    const sale = await Sale.findByPk(req.params.saleId, { include: saleIncludes });
    return res.json({ success: true, data: sale });
  } catch (err: any) {
    const errMsg = err.errors ? err.errors.map((e: any) => `${e.path}: ${e.message}`).join(", ") : err.message;
    console.error("cancelSale error:", errMsg, err);
    return res.status(err.status || 500).json({ success: false, message: errMsg });
  }
}

/**
 * RETURNS: partial or full product return. Restocks inventory,
 * credits the customer ledger for the refund amount, and marks each
 * returned line's returned_quantity so it can't be double-returned.
 * Body: { items: [{ saleItemId, quantity, reason? }], reason? }
 */
export async function returnSale(req: Request, res: Response) {
  const { items, reason } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: "items must be a non-empty array" });
  }

  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.shopId!;
  const { actorType, actorId } = actorFromReq(req);

  try {
    const result = await sequelize.transaction(async (t) => {
      const where: any = { id: req.params.saleId, owner_id: ownerId };
      if (!req.auth!.isOwner) {
        where.shop_id = shopId;
      }
      // Lock the row on its own: Postgres refuses FOR UPDATE across the outer
      // join an include makes. Its lines are loaded right after.
      const sale = await Sale.findOne({
        where,
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (sale) (sale as any).items = await SaleItem.findAll({ where: { sale_id: sale.id }, transaction: t });
      if (!sale) throw Object.assign(new Error("Sale not found"), { status: 404 });
      if (sale.status === "cancelled") throw Object.assign(new Error("Cannot return items on a cancelled sale"), { status: 400 });

      const targetShopId = sale.shop_id; // Stock and ledger stay with original shop

      const saleReturn = await SaleReturn.create(
        {
          owner_id: ownerId,
          shop_id: targetShopId,
          sale_id: sale.id,
          customer_id: sale.customer_id,
          return_date: new Date(),
          reason: reason ?? null,
          refund_amount: 0,
          actor_type: actorType,
          actor_id: actorId,
        },
        { transaction: t }
      );

      let totalRefund = 0;
      const saleItems = (sale as any).items as SaleItem[];

      for (const line of items) {
        const saleItem = saleItems.find((si) => Number(si.id) === Number(line.saleItemId));
        if (!saleItem) throw Object.assign(new Error(`Sale item ${line.saleItemId} not found on this sale`), { status: 404 });

        const returnQty = Number(line.quantity);
        const availableQty = saleItem.quantity - saleItem.returned_quantity;
        if (!returnQty || returnQty <= 0 || returnQty > availableQty) {
          throw Object.assign(
            new Error(`Invalid return quantity for ${saleItem.product_name}: available ${availableQty}`),
            { status: 400 }
          );
        }

        const perUnitTotal = round2(Number(saleItem.total_amount) / saleItem.quantity);
        const refundAmount = round2(perUnitTotal * returnQty);
        totalRefund = round2(totalRefund + refundAmount);

        await SaleReturnItem.create(
          {
            sale_return_id: saleReturn.id,
            sale_item_id: saleItem.id,
            product_id: saleItem.product_id,
            quantity: returnQty,
            rate: saleItem.rate,
            refund_amount: refundAmount,
          },
          { transaction: t }
        );

        saleItem.returned_quantity += returnQty;
        await saleItem.save({ transaction: t });

        await recordStockMovement({
          ownerId,
          shopId: targetShopId,
          productId: saleItem.product_id,
          type: "customer_return",
          quantity: returnQty,
          actorType,
          actorId,
          referenceType: "SaleReturn",
          referenceId: saleReturn.id,
          notes: `Return against ${sale.invoice_number}`,
          externalTransaction: t,
        });
      }

      saleReturn.refund_amount = totalRefund;
      saleReturn.reference_code = `RET${String(saleReturn.id).padStart(6, "0")}`;
      await saleReturn.save({ transaction: t });

      await recordLedgerEntry({
        ownerId,
        shopId: targetShopId,
        customerId: sale.customer_id,
        saleId: sale.id,
        entryType: "credit",
        amount: totalRefund,
        referenceType: "SaleReturn",
        referenceId: saleReturn.id,
        referenceCode: saleReturn.reference_code,
        description: `Return against ${sale.invoice_number}`,
        actorType,
        actorId,
        externalTransaction: t,
      });

      sale.returned_amount = round2(Number(sale.returned_amount || 0) + totalRefund);
      sale.total_amount = round2(Number(sale.total_amount) - totalRefund);
      sale.due_amount = Math.max(0, round2(Number(sale.due_amount) - totalRefund));
      const allReturned = saleItems.every((si) => si.returned_quantity >= si.quantity);
      sale.status = allReturned ? "returned" : "partially_returned";
      sale.payment_status = computeBillPaymentStatus(sale.total_amount, sale.paid_amount, sale.status);
      await sale.save({ transaction: t });

      if (sale.order_id) {
        const order = await Order.findByPk(sale.order_id, { transaction: t });
        if (order) {
          const oldStatus = order.status;
          if (allReturned) {
            order.status = "returned";
            await order.save({ transaction: t });
            await OrderStatusHistory.create(
              {
                order_id: order.id,
                from_status: oldStatus,
                to_status: "returned",
                note: `All items returned on invoice #${sale.invoice_number}`,
                changed_by_type: actorType,
                changed_by_id: actorId,
              },
              { transaction: t }
            );
          }
        }
      }

      // Customer notification
      if (sale.customer_id) {
        try {
          await Notification.create(
            {
              owner_id: ownerId,
              shop_id: targetShopId,
              recipient_type: "customer",
              recipient_id: sale.customer_id,
              type: "return_processed",
              title: `Return Processed: Invoice #${sale.invoice_number}`,
              message: `Your return for invoice #${sale.invoice_number} has been processed. ₹${totalRefund.toFixed(2)} has been credited to your ledger account.`,
              reference_type: "SaleReturn",
              reference_id: saleReturn.id,
              is_read: false,
            },
            { transaction: t }
          );
        } catch (notifErr) {
          console.warn("Could not create customer return notification:", notifErr);
        }
      }

      // Staff audit notification to owner if employee processed
      if (!req.auth!.isOwner) {
        try {
          await Notification.create(
            {
              owner_id: ownerId,
              shop_id: targetShopId,
              recipient_type: "owner",
              recipient_id: ownerId,
              type: "return_processed",
              title: `Return Recorded: Invoice #${sale.invoice_number}`,
              message: `Staff processed return of ₹${totalRefund.toFixed(2)} for ${sale.invoice_number}.`,
              reference_type: "SaleReturn",
              reference_id: saleReturn.id,
              is_read: false,
            },
            { transaction: t }
          );
        } catch (notifErr) {
          console.warn("Could not create owner return notification:", notifErr);
        }
      }

      await logAudit({
        req,
        module: "sales",
        action: "return",
        entityType: "SaleReturn",
        entityId: saleReturn.id,
        details: { saleId: sale.id, refundAmount: totalRefund },
      });

      return saleReturn.id;
    });

    const saleReturn = await SaleReturn.findByPk(result, { include: [{ model: SaleReturnItem, as: "items" }] });
    return res.status(201).json({ success: true, data: saleReturn });
  } catch (err: any) {
    const errMsg = err.errors ? err.errors.map((e: any) => `${e.path}: ${e.message}`).join(", ") : err.message;
    console.error("returnSale error:", errMsg, err);
    return res.status(err.status || 500).json({ success: false, message: errMsg });
  }
}

/** Streams a printable/downloadable PDF invoice for the given sale. */
export async function downloadBillPdf(req: Request, res: Response) {
  const where: any = { id: req.params.saleId, owner_id: req.auth!.ownerId };
  if (!req.auth!.isOwner) {
    where.shop_id = req.auth!.shopId;
  }
  const sale = await Sale.findOne({
    where,
    include: saleIncludes,
  });
  if (!sale) return res.status(404).json({ success: false, message: "Sale not found" });

  streamBillPdf(res, sale.toJSON());
}

/** Sends or re-sends the invoice email (with attached PDF) to the customer. */
export async function sendSaleEmail(req: Request, res: Response) {
  const where: any = { id: req.params.saleId, owner_id: req.auth!.ownerId };
  if (!req.auth!.isOwner) {
    where.shop_id = req.auth!.shopId;
  }
  const sale = await Sale.findOne({
    where,
    include: saleIncludes,
  });
  if (!sale) return res.status(404).json({ success: false, message: "Sale not found" });

  const saleAny = sale as any;
  const targetEmail = req.body?.email?.trim() || saleAny.customer?.email?.trim();

  if (!targetEmail || !targetEmail.includes("@")) {
    return res.status(400).json({
      success: false,
      message: "Customer does not have a registered email address. Please provide a valid email.",
    });
  }

  // Update customer email if not set
  if (saleAny.customer && !saleAny.customer.email && targetEmail) {
    saleAny.customer.email = targetEmail;
    await saleAny.customer.save().catch(() => {});
  }

  const itemSummaries = (saleAny.items || []).map((it: any) => ({
    productName: it.product_name,
    quantity: Number(it.quantity),
    rate: Number(it.rate),
    totalAmount: Number(it.total_amount),
  }));

  let pdfBuffer: Buffer | undefined;
  try {
    pdfBuffer = await generateBillPdfBuffer(sale.toJSON());
  } catch (pdfErr) {
    console.warn("Could not generate PDF attachment:", pdfErr);
  }

  const result = await sendBillEmail({
    ownerId: req.auth!.ownerId,
    shopId: sale.shop_id,
    customerId: sale.customer_id,
    customerEmail: targetEmail,
    customerName: saleAny.customer?.name,
    invoiceNumber: sale.invoice_number,
    totalAmount: Number(sale.total_amount),
    paidAmount: Number(sale.paid_amount),
    dueAmount: Number(sale.due_amount),
    paymentStatus: sale.payment_status || sale.status,
    invoiceDate: sale.invoice_date,
    items: itemSummaries,
    pdfAttachment: pdfBuffer ? { filename: `${sale.invoice_number}.pdf`, content: pdfBuffer } : undefined,
  });

  if (!result.success && !result.skipped) {
    return res.status(500).json({ success: false, message: result.error || "Failed to deliver email" });
  }

  return res.json({
    success: true,
    message: `Invoice #${sale.invoice_number} sent to ${targetEmail}`,
    emailNotificationId: result.emailNotificationId,
  });
}

/** Updates a sale (status, paidAmount, notes) */
export async function updateSale(req: Request, res: Response) {
  const { saleId } = req.params;
  const { status, paidAmount, notes } = req.body;
  const ownerId = req.auth!.ownerId;

  try {
    const sale = await Sale.findOne({
      where: {
        owner_id: ownerId,
        [Op.or]: buildSaleLookupConditions(saleId),
      },
      include: saleIncludes,
    });

    if (!sale) {
      return res.status(404).json({ success: false, message: "Sale not found" });
    }

    if (status !== undefined) {
      const cleanStatus = String(status).toLowerCase().trim();
      if (cleanStatus === "paid") {
        const previousDue = Number(sale.due_amount);
        sale.status = "paid";
        sale.paid_amount = sale.total_amount;
        sale.due_amount = 0;
        if (previousDue > 0 && sale.customer_id) {
          try {
            const actorType = req.auth!.isOwner ? "owner" : "employee";
            const actorId = req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || req.auth!.ownerId);
            const receiptCode = await nextPaymentCode(ownerId);
            await recordLedgerEntry({
              ownerId,
              shopId: sale.shop_id,
              customerId: sale.customer_id,
              entryType: "credit",
              amount: previousDue,
              referenceType: "SalePayment",
              referenceId: sale.id,
              referenceCode: receiptCode,
              paymentMethod: "cash",
              notes: notes || `Bill marked Paid: ${sale.invoice_number}`,
              description: `Payment for ${sale.invoice_number} (Marked Paid)`,
              actorType,
              actorId,
            });
          } catch (payErr) {
            console.error("Warning: Could not record payment for marked paid bill:", payErr);
          }
        }
      } else if (cleanStatus === "unpaid" || cleanStatus === "pending") {
        const previousPaid = Number(sale.paid_amount || 0);
        sale.status = "unpaid";
        sale.paid_amount = 0;
        sale.due_amount = sale.total_amount;
        if (previousPaid > 0.01 && sale.customer_id) {
          try {
            const actorType = req.auth!.isOwner ? "owner" : "employee";
            const actorId = req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || req.auth!.ownerId);
            const activeCredits = await CustomerLedger.findAll({
              where: {
                customer_id: sale.customer_id,
                reference_id: sale.id,
                reference_type: { [Op.in]: ["SalePayment", "Payment"] },
                entry_type: "credit",
                status: "active",
              },
            });
            for (const c of activeCredits) {
              c.status = "reversed";
              await c.save();
            }
            await recordLedgerEntry({
              ownerId,
              shopId: sale.shop_id,
              customerId: sale.customer_id,
              entryType: "debit",
              amount: previousPaid,
              referenceType: "PaymentReversal",
              referenceId: sale.id,
              description: `Payment reversal for ${sale.invoice_number} (Marked Unpaid)`,
              actorType,
              actorId,
            });
          } catch (revErr) {
            console.error("Warning: Could not reverse payment for unpaid bill:", revErr);
          }
        }
      } else if (cleanStatus === "partially_paid" || cleanStatus === "partial") {
        sale.status = "partially_paid";
        if (paidAmount !== undefined) {
          const numPaid = Math.min(Number(sale.total_amount), Math.max(0, Number(paidAmount)));
          sale.paid_amount = numPaid;
          sale.due_amount = Math.max(0, round2(Number(sale.total_amount) - numPaid));
          if (sale.due_amount <= 0.01) {
            sale.due_amount = 0;
            sale.status = "paid";
          }
        }
      } else if (cleanStatus === "cancelled") {
        sale.status = "cancelled";
        sale.due_amount = 0;
      } else if (cleanStatus === "refund_pending" || cleanStatus === "refund pending") {
        if (Number(sale.paid_amount || 0) <= 0.01) {
          return res.status(400).json({ success: false, message: "Cannot mark Refund Pending without received payments" });
        }
        sale.refund_pending = true;
        sale.payment_failed = false;
      } else if (cleanStatus === "failed") {
        sale.payment_failed = Number(sale.paid_amount || 0) <= 0.01;
        sale.refund_pending = false;
      }
      sale.payment_status = computeBillPaymentStatus(
        sale.total_amount,
        sale.paid_amount,
        sale.status,
        Number(sale.refunded_amount || 0),
        { refundPending: Boolean(sale.refund_pending), failed: Boolean(sale.payment_failed) }
      );
    }

    if (notes !== undefined) {
      sale.notes = notes;
    }

    await sale.save();
    return res.json({ success: true, data: sale });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Record a refund payout or mark Refund Pending against a Bill/Sale.
 * POST /api/sales/:saleId/refunds
 */
export async function recordSaleRefund(req: Request, res: Response) {
  const { saleId } = req.params;
  const { amount, paymentMethod, method, referenceNumber, referenceCode, notes, markPending, transactionDate } = req.body;
  const ownerId = req.auth!.ownerId;
  const { actorType, actorId } = actorFromReq(req);
  const methodCode = normalizePaymentMethodCode(paymentMethod || method || "cash");
  const methodLabel = formatPaymentMethodLabel(methodCode);

  try {
    const updatedSale = await sequelize.transaction(async (t) => {
      const sale = await Sale.findOne({
        where: { owner_id: ownerId, [Op.or]: buildSaleLookupConditions(saleId) },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!sale) throw Object.assign(new Error("Sale not found"), { status: 404 });

      const currentPaid = round2(Number(sale.paid_amount || 0));
      const currentRefunded = round2(Number(sale.refunded_amount || 0));
      const availableRefund = Math.max(0, round2(currentPaid - currentRefunded));

      if (currentPaid <= 0.01) {
        throw Object.assign(new Error("Cannot refund a bill that has ₹0 received payments"), { status: 400 });
      }

      if (markPending) {
        sale.refund_pending = true;
        sale.payment_failed = false;
        sale.payment_status = computeBillPaymentStatus(
          sale.total_amount,
          currentPaid,
          sale.status,
          currentRefunded,
          { refundPending: true, failed: false }
        );
        await sale.save({ transaction: t });
        await StatusHistory.create(
          {
            shop_id: sale.shop_id,
            entity_type: "bill",
            entity_id: sale.id,
            old_status: sale.payment_status,
            new_status: "REFUND_PENDING",
            changed_by_id: actorId,
            changed_by_role: actorType,
            reason: notes || "Marked Refund Pending",
          },
          { transaction: t }
        );
        return sale.id;
      }

      const numAmount = round2(Number(amount || 0));
      if (!numAmount || numAmount <= 0) {
        throw Object.assign(new Error("Refund amount must be positive"), { status: 400 });
      }
      if (numAmount > availableRefund + 0.01) {
        throw Object.assign(new Error(`Refund amount ₹${numAmount} exceeds refundable balance ₹${availableRefund}`), { status: 400 });
      }

      const newRefunded = round2(currentRefunded + numAmount);
      sale.refunded_amount = newRefunded;
      sale.refund_pending = false;
      sale.payment_failed = false;
      sale.payment_status = computeBillPaymentStatus(sale.total_amount, currentPaid, sale.status, newRefunded);
      await sale.save({ transaction: t });

      if (sale.customer_id) {
        await recordLedgerEntry({
          ownerId,
          shopId: sale.shop_id,
          customerId: sale.customer_id,
          saleId: sale.id,
          entryType: "debit",
          amount: numAmount,
          referenceType: "SaleRefund",
          referenceId: sale.id,
          referenceCode: referenceNumber || referenceCode || undefined,
          paymentMethod: methodCode,
          notes: notes || `Refund against ${sale.invoice_number}`,
          description: `Refund payout for ${sale.invoice_number} (${methodLabel})`,
          actorType,
          actorId,
          entryDate: transactionDate ? new Date(transactionDate) : new Date(),
          externalTransaction: t,
        });
      }

      await StatusHistory.create(
        {
          shop_id: sale.shop_id,
          entity_type: "bill",
          entity_id: sale.id,
          old_status: "PAID",
          new_status: sale.payment_status,
          changed_by_id: actorId,
          changed_by_role: actorType,
          reason: `Refund ₹${numAmount} via ${methodLabel}`,
        },
        { transaction: t }
      );

      if (sale.order_id) {
        const order = await Order.findByPk(sale.order_id, { transaction: t });
        if (order) {
          order.refunded_amount = newRefunded;
          order.payment_status =
            newRefunded >= currentPaid - 0.01 ? "Refunded" : "Partially Refunded";
          await order.save({ transaction: t });
        }
      }

      return sale.id;
    });

    const reloaded = await Sale.findByPk(updatedSale, { include: saleIncludes });
    return res.status(201).json({
      success: true,
      message: markPending ? "Marked bill as Refund Pending" : "Bill refund recorded successfully",
      data: reloaded,
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Failed to record refund" });
  }
}

/** Daily Cash Register Closing summary report (Feature 182) */
export async function getCashRegisterDailySummary(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = Number(req.query.shopId || req.auth!.shopId);
    if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

    const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));
    const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

    const session = await CashRegisterSession.findOne({
      where: { owner_id: ownerId, shop_id: shopId, session_date: dateStr },
    });

    const sales = await Sale.findAll({
      where: {
        owner_id: ownerId,
        shop_id: shopId,
        invoice_date: { [Op.between]: [startOfDay, endOfDay] },
        status: { [Op.ne]: "cancelled" },
      },
    });

    let cashSales = 0;
    let upiSales = 0;
    let cardSales = 0;
    let khataSales = 0;
    let totalSales = 0;

    for (const s of sales) {
      const total = Number(s.total_amount) || 0;
      const paid = Number(s.paid_amount) || 0;
      const method = String(s.payment_method || "cash").toLowerCase();

      totalSales += total;

      if (s.status === "paid" || paid > 0) {
        if (method.includes("cash")) cashSales += paid;
        else if (method.includes("upi")) upiSales += paid;
        else if (method.includes("card")) cardSales += paid;
        else cashSales += paid;
      }

      if (Number(s.due_amount) > 0 || method.includes("credit") || method.includes("khata")) {
        khataSales += Number(s.due_amount) || (total - paid);
      }
    }

    const returns = await SaleReturn.findAll({
      where: {
        owner_id: ownerId,
        shop_id: shopId,
        return_date: { [Op.between]: [startOfDay, endOfDay] },
      },
    });

    const returnsAmount = returns.reduce((acc, r) => acc + (Number(r.refund_amount) || 0), 0);
    const openingCash = session ? Number(session.opening_cash) : 0;
    const expectedCash = round2(openingCash + cashSales - returnsAmount);

    return res.json({
      success: true,
      data: {
        sessionDate: dateStr,
        shopId,
        status: session?.status || "open",
        openingCash,
        cashSales: round2(cashSales),
        upiSales: round2(upiSales),
        cardSales: round2(cardSales),
        khataSales: round2(khataSales),
        returnsAmount: round2(returnsAmount),
        totalSales: round2(totalSales),
        expectedCash,
        actualCash: session?.actual_cash !== undefined ? Number(session.actual_cash) : expectedCash,
        difference: session ? Number(session.difference) : 0,
        billsCount: sales.length,
        closedAt: session?.closed_at || null,
        notes: session?.notes || null,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load cash register summary" });
  }
}

/** Close and reconcile the daily cash register (Feature 182) */
export async function closeCashRegister(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const { shopId, date, openingCash, actualCash, notes } = req.body;
    if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

    const dateStr = String(date || new Date().toISOString().slice(0, 10));
    const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

    const sales = await Sale.findAll({
      where: {
        owner_id: ownerId,
        shop_id: Number(shopId),
        invoice_date: { [Op.between]: [startOfDay, endOfDay] },
        status: { [Op.ne]: "cancelled" },
      },
    });

    let cashSales = 0;
    let upiSales = 0;
    let cardSales = 0;
    let khataSales = 0;

    for (const s of sales) {
      const paid = Number(s.paid_amount) || 0;
      const method = String(s.payment_method || "cash").toLowerCase();
      if (s.status === "paid" || paid > 0) {
        if (method.includes("cash")) cashSales += paid;
        else if (method.includes("upi")) upiSales += paid;
        else if (method.includes("card")) cardSales += paid;
        else cashSales += paid;
      }
      if (Number(s.due_amount) > 0) khataSales += Number(s.due_amount);
    }

    const returns = await SaleReturn.findAll({
      where: {
        owner_id: ownerId,
        shop_id: Number(shopId),
        return_date: { [Op.between]: [startOfDay, endOfDay] },
      },
    });
    const returnsAmount = returns.reduce((acc, r) => acc + (Number(r.refund_amount) || 0), 0);

    const openCash = Number(openingCash || 0);
    const expectedCash = round2(openCash + cashSales - returnsAmount);
    const actCash = Number(actualCash || 0);
    const difference = round2(actCash - expectedCash);

    let session = await CashRegisterSession.findOne({
      where: { owner_id: ownerId, shop_id: Number(shopId), session_date: dateStr },
    });

    if (session) {
      session.opening_cash = openCash;
      session.cash_sales = round2(cashSales);
      session.upi_sales = round2(upiSales);
      session.card_sales = round2(cardSales);
      session.khata_sales = round2(khataSales);
      session.returns_amount = round2(returnsAmount);
      session.expected_cash = expectedCash;
      session.actual_cash = actCash;
      session.difference = difference;
      session.bills_count = sales.length;
      session.status = "closed";
      session.notes = notes || null;
      session.closed_at = new Date();
      await session.save();
    } else {
      session = await CashRegisterSession.create({
        owner_id: ownerId,
        shop_id: Number(shopId),
        session_date: dateStr,
        opening_cash: openCash,
        cash_sales: round2(cashSales),
        upi_sales: round2(upiSales),
        card_sales: round2(cardSales),
        khata_sales: round2(khataSales),
        returns_amount: round2(returnsAmount),
        expected_cash: expectedCash,
        actual_cash: actCash,
        difference,
        bills_count: sales.length,
        status: "closed",
        notes: notes || null,
        closed_at: new Date(),
      });
    }

    await logAudit({
      req,
      module: "sales",
      action: "close_cash_register",
      entityType: "CashRegisterSession",
      entityId: session.id,
      details: {
        date: dateStr,
        expectedCash,
        actualCash: actCash,
        difference,
        notes,
      },
    });

    return res.json({
      success: true,
      message: "Cash register closed and reconciled successfully",
      data: session,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to close cash register" });
  }
}


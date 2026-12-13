import { Request, Response } from "express";
import { onInvoiceCreated, onPaymentReceived, onOrderStatusChanged } from "../utils/messaging/hooks";
import { withBillPayment, CONVERTED_SALE_ATTRS } from "../utils/orderPayment";
import { Op } from "sequelize";
import {
  sequelize,
  Order,
  OrderItem,
  OrderStatusHistory,
  OrderPaymentTransaction,
  Customer,
  Shop,
  Owner,
  Employee,
  Notification,
  Sale,
  SaleItem,
  CustomerLedger,
  Product,
  ProductStock,
} from "../models";
import { ORDER_STATUSES, OrderStatus } from "../models/Order";
import { PAYMENT_METHODS, PaymentMethod, computeBillPaymentStatus, computeSaleStatus } from "../models/Sale";
import {
  ORDER_STATUS_DEFINITIONS,
  ORDER_WORKFLOW_TRANSITIONS,
  PAYMENT_METHODS_MASTER,
  PAYMENT_STATUS_DEFINITIONS,
  computeOrderAmounts,
  formatOrderStatusLabel,
  formatPaymentMethodLabel,
  isPermittedOrderTransition,
  normalizeOrderStatusKey,
  normalizePaymentMethodCode,
  normalizePaymentStatusLabel,
} from "../constants/paymentStatus";
import { hasModulePermission } from "../middleware/permission";
import { recordStockMovement } from "../utils/inventory";
import { nextPaymentCode, recordLedgerEntry } from "../utils/ledger";
import { nextOrderNumber } from "../utils/orderNumber";
import { nextInvoiceNumber } from "../utils/invoice";
import { sendBillEmail, sendPaymentReceiptEmail } from "../utils/mailer";
import { ILIKE } from "../utils/dbLike";

/**
 * Sales channel of an order, derived from who placed it (persisted as orders.placed_by):
 * customer portal / marketplace orders are "online", staff/counter orders are "offline".
 * Legacy rows without placed_by were created by staff (the column defaults to "staff").
 */
export type OrderChannel = "online" | "offline";
export function orderChannel(placedBy?: string | null): OrderChannel {
  return placedBy === "customer" ? "online" : "offline";
}
function withChannel(order: any) {
  const json = typeof order?.toJSON === "function" ? order.toJSON() : order;
  return withBillPayment({ ...json, channel: orderChannel(json?.placed_by) });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function resolveActorInfo(req: Request): Promise<{
  actorType: "owner" | "employee";
  actorId: number;
  actorName: string;
}> {
  if (req.auth!.isOwner) {
    const owner = await Owner.findByPk(req.auth!.ownerId, { attributes: ["id", "name", "email"] }).catch(() => null);
    return {
      actorType: "owner",
      actorId: req.auth!.ownerId,
      actorName: owner?.name || owner?.email || `Owner #${req.auth!.ownerId}`,
    };
  }
  const empId = req.auth!.employeeId || req.auth!.ownerId;
  const emp = empId ? await Employee.findByPk(empId, { attributes: ["id", "name", "email"] }).catch(() => null) : null;
  return {
    actorType: "employee",
    actorId: empId,
    actorName: emp?.name || emp?.email || req.auth!.roleName || `Employee #${empId}`,
  };
}

/**
 * 0. Status & Payment Method Master Metadata for NSYU Business Suite
 */
export async function getOrderMeta(_req: Request, res: Response) {
  return res.json({
    success: true,
    data: {
      orderStatuses: ORDER_STATUS_DEFINITIONS,
      orderTransitions: ORDER_WORKFLOW_TRANSITIONS,
      paymentStatuses: PAYMENT_STATUS_DEFINITIONS,
      paymentMethods: PAYMENT_METHODS_MASTER,
    },
  });
}

export function buildOrderLookupConditions(idOrNumber: string | number, bodyOrderNum?: string | null): any[] {
  const rawId = String(idOrNumber || bodyOrderNum || "").trim();
  const cleanId = rawId.replace(/^[#\s]+/, "").trim();
  const isNumeric = /^\d+$/.test(cleanId);
  const numPart = cleanId.replace(/[^0-9]/g, "");

  const variants = new Set<string>();
  if (rawId) variants.add(rawId);
  if (cleanId) variants.add(cleanId);
  if (cleanId) variants.add(cleanId.toUpperCase()); // O261201094924 typed as o2612...
  if (cleanId.startsWith("ORD-")) variants.add(cleanId.replace("ORD-", "ORD"));
  if (cleanId.startsWith("ORD")) variants.add(cleanId.replace("ORD", "ORD-"));
  if (numPart) {
    variants.add(`ORD${numPart}`);
    variants.add(`ORD-${numPart}`);
    variants.add(`ORD${numPart.padStart(6, "0")}`);
    variants.add(`ORD-${numPart.padStart(6, "0")}`);
  }
  if (bodyOrderNum) {
    const cleanBody = String(bodyOrderNum).replace(/^[#\s]+/, "").trim();
    variants.add(cleanBody);
    const bodyNum = cleanBody.replace(/[^0-9]/g, "");
    if (bodyNum) {
      variants.add(`ORD${bodyNum}`);
      variants.add(`ORD-${bodyNum}`);
      variants.add(`ORD${bodyNum.padStart(6, "0")}`);
      variants.add(`ORD-${bodyNum.padStart(6, "0")}`);
    }
  }

  const orList: any[] = Array.from(variants).map((v) => ({ order_number: v }));
  if (isNumeric && Number(cleanId) < 1000000000) {
    orList.push({ id: Number(cleanId) });
  }
  return orList;
}

const ALLOWED_STATUS_TRANSITIONS = ORDER_WORKFLOW_TRANSITIONS;

/**
 * Returns KPI statistics for orders overview matching Image 1
 */
export async function getOrderStats(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.shopId;

  const baseWhere: any = { owner_id: ownerId };
  if (shopId) baseWhere.shop_id = shopId;

  try {
    const [total, pending, processing, delivered, cancelled] = await Promise.all([
      Order.count({ where: baseWhere }),
      Order.count({ where: { ...baseWhere, status: { [ILIKE]: "pending" } } }),
      Order.count({ where: { ...baseWhere, status: { [ILIKE]: "processing" } } }),
      Order.count({ where: { ...baseWhere, status: { [ILIKE]: "delivered" } } }),
      Order.count({ where: { ...baseWhere, status: { [ILIKE]: "cancelled" } } }),
    ]);

    return res.json({
      success: true,
      data: {
        totalOrders: total || 0,
        pendingOrders: pending || 0,
        processingOrders: processing || 0,
        deliveredOrders: delivered || 0,
        cancelledOrders: cancelled || 0,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load order stats" });
  }
}

/**
 * 1. Order List – View, search and filter all orders.
 */
export async function getOrders(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const { status, paymentStatus, customerId, search, startDate, endDate, channel, shopId: queryShopId, allShops } = req.query;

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

  // Scoping for customer portal
  if (req.auth?.isCustomer && req.auth.customerId) {
    where.customer_id = req.auth.customerId;
  } else if (customerId) {
    where.customer_id = customerId;
  }

  if (status && status !== "all") {
    const cleanFilter = normalizeOrderStatusKey(String(status));
    if (cleanFilter === "BILLED") {
      where.status = { [Op.in]: ["BILLED", "billed", "converted_to_bill"] };
    } else {
      where.status = { [ILIKE]: cleanFilter };
    }
  }

  if (startDate || endDate) {
    where.order_date = {};
    if (startDate) where.order_date[Op.gte] = new Date(String(startDate));
    if (endDate) {
      const end = new Date(String(endDate));
      // A plain date ("2026-11-22") means "through the end of that day".
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) end.setHours(23, 59, 59, 999);
      where.order_date[Op.lte] = end;
    }
  }

  const andConditions: any[] = [];
  if (channel === "online") {
    where.placed_by = "customer";
  } else if (channel === "offline") {
    andConditions.push({ [Op.or]: [{ placed_by: "staff" }, { placed_by: null }] });
  } else if (channel !== undefined && channel !== "all") {
    return res.status(400).json({ success: false, message: "channel must be online, offline or all" });
  }

  const customerWhere: any = {};
  if (search) {
    const q = `%${String(search).trim()}%`;
    where[Op.or] = [
      { order_number: { [ILIKE]: q } },
      { remarks: { [ILIKE]: q } },
      { payment_method: { [ILIKE]: q } },
      { "$customer.name$": { [ILIKE]: q } },
      { "$customer.phone$": { [ILIKE]: q } },
      { "$customer.email$": { [ILIKE]: q } },
    ];
  }
  if (andConditions.length) where[Op.and] = andConditions;

  try {
    const orders = await Order.findAll({
      where,
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer", where: customerWhere, required: false },
        { model: Shop, as: "shop", attributes: ["id", "name"] },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
        { model: OrderPaymentTransaction, as: "paymentTransactions", required: false },
      ],
      order: [
        ["order_date", "DESC"],
        ["created_at", "DESC"],
        [{ model: OrderPaymentTransaction, as: "paymentTransactions" }, "transaction_date", "DESC"],
      ],
    });

    let enriched = orders.map(withChannel);
    if (paymentStatus && paymentStatus !== "all") {
      const targetPay = normalizePaymentStatusLabel(String(paymentStatus)) || String(paymentStatus).trim();
      enriched = enriched.filter(
        (o: any) =>
          String(o.payment_status || "").toLowerCase() === String(targetPay).toLowerCase()
      );
    }

    const paymentMethodFilter = req.query.paymentMethod;
    if (paymentMethodFilter && paymentMethodFilter !== "all") {
      const targetCode = normalizePaymentMethodCode(String(paymentMethodFilter));
      enriched = enriched.filter(
        (o: any) => normalizePaymentMethodCode(o.payment_method) === targetCode
      );
    }

    return res.json({ success: true, count: enriched.length, data: enriched });
  } catch (err: any) {
    console.error("❌ getOrders failed:", err);
    return res.status(500).json({ success: false, message: err.message || "Failed to fetch orders" });
  }
}

/**
 * 4. Order Details – View customer, products, payment and delivery information.
 */
export async function getOrderById(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const { id } = req.params;
  const orList = buildOrderLookupConditions(id);

  try {
    const order = await Order.findOne({
      where: { owner_id: ownerId, [Op.or]: orList },
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name", "address", "phone", "email", "logo"] },
        // Real status timeline for the order view / tracking screen.
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: OrderPaymentTransaction, as: "paymentTransactions", required: false },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
      order: [
        [{ model: OrderStatusHistory, as: "statusHistory" }, "created_at", "ASC"],
        [{ model: OrderPaymentTransaction, as: "paymentTransactions" }, "transaction_date", "DESC"],
      ],
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    return res.json({ success: true, data: withChannel(order) });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to fetch order" });
  }
}

/**
 * 2. Create New Order & 3. Order Confirmation
 */
export async function createOrder(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.shopId || 1;
  const {
    customerId,
    customer: newCustomerInput,
    items,
    orderDate,
    expectedDeliveryDate,
    orderType = "Walk-in",
    paymentMethod = "Cash",
    paymentStatus: requestedPaymentStatus,
    paidAmount: requestedPaidAmount,
    advanceAmount: requestedAdvanceAmount,
    shippingAddress,
    discountAmount = 0,
    taxPercent,
    remarks,
    orderNumber: customOrderNumber,
    status = "pending",
  } = req.body;
  const actorInfo = await resolveActorInfo(req);

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: "items must be a non-empty array" });
  }

  if (!customerId && !newCustomerInput?.name) {
    return res.status(400).json({ success: false, message: "customerId or customer.name is required" });
  }

  try {
    const result = await sequelize.transaction(async (t) => {
      // 1. Resolve or create customer
      let resolvedCustomerId = customerId;
      if (!resolvedCustomerId && newCustomerInput?.name) {
        let existingCust = null;
        if (newCustomerInput.phone) {
          existingCust = await Customer.findOne({
            where: { owner_id: ownerId, phone: newCustomerInput.phone },
            transaction: t,
          });
        }
        if (existingCust) {
          resolvedCustomerId = existingCust.id;
        } else {
          const createdCust = await Customer.create(
            {
              owner_id: ownerId,
              name: newCustomerInput.name,
              phone: newCustomerInput.phone ?? null,
              email: newCustomerInput.email ?? null,
              address: newCustomerInput.address ?? null,
            },
            { transaction: t }
          );
          resolvedCustomerId = createdCust.id;
        }
      }

      // 2. Calculate totals and price items (respect shop defaultGstRate, default 0)
      const shopRow = await Shop.findByPk(shopId, { transaction: t });
      const shopDefaultGst = Number((shopRow?.settings as any)?.defaultGstRate ?? 0);

      let subtotal = 0;
      let totalItemDiscount = 0;
      let totalCalculatedTax = 0;
      const preparedItems: any[] = [];

      for (const item of items) {
        const qty = Number(item.quantity || item.qty || 1);
        // No price sent (e.g. only productId): use the product's own selling
        // price and name, the same way a bill does, so the order is not ₹0.
        const givenId = item.productId || item.product_id || null;
        const catalogProduct = givenId
          ? await Product.findOne({ where: { id: givenId, owner_id: ownerId }, attributes: ["id", "name", "sku", "selling_price"], transaction: t })
          : null;
        let rate = Number(item.rate || item.price || 0);
        if (!(rate > 0) && catalogProduct) rate = Number(catalogProduct.selling_price) || 0;
        const disc = Number(item.discountPercent || item.discount || 0);
        const itemGst = item.gstPercent !== undefined
          ? Number(item.gstPercent)
          : (taxPercent !== undefined ? Number(taxPercent) : shopDefaultGst);

        const lineSubtotal = round2(rate * qty);
        const lineDiscAmount = round2((lineSubtotal * disc) / 100);
        const taxable = Math.max(0, round2(lineSubtotal - lineDiscAmount));
        const lineTax = round2((taxable * itemGst) / 100);
        const lineAmount = round2(taxable + lineTax);

        subtotal = round2(subtotal + lineSubtotal);
        totalItemDiscount = round2(totalItemDiscount + lineDiscAmount);
        totalCalculatedTax = round2(totalCalculatedTax + lineTax);

        let resolvedProdId = item.productId || item.product_id || null;
        if (!resolvedProdId && (item.sku || item.code || item.productName || item.desc)) {
          const skuVal = String(item.sku || item.code || "").trim();
          const nameVal = String(item.productName || item.desc || "").trim();
          const orConditions: any[] = [];
          if (skuVal) orConditions.push({ sku: skuVal });
          if (nameVal) orConditions.push({ name: nameVal });
          if (orConditions.length > 0) {
            const foundP = await Product.findOne({
              where: { owner_id: ownerId, [Op.or]: orConditions },
              transaction: t,
            });
            if (foundP) resolvedProdId = foundP.id;
          }
        }

        preparedItems.push({
          product_id: resolvedProdId,
          product_name: item.productName || item.desc || catalogProduct?.name || "Item",
          sku: item.sku || item.code || catalogProduct?.sku || "ITEM",
          available_stock: Number(item.availableStock || item.stock || 25),
          quantity: qty,
          rate,
          discount_percent: disc,
          gst_percent: itemGst,
          tax_amount: lineTax,
          amount: lineAmount,
        });
      }

      const overallDiscount = round2(Number(discountAmount) || 0);
      const totalDiscount = round2(totalItemDiscount + overallDiscount);
      const finalOrderTotal = round2(subtotal - totalDiscount + totalCalculatedTax);

      // 3. Order number: "O" + YYMMDDHHmmss (see utils/orderNumber.ts)
      const orderNumber = await nextOrderNumber({ ownerId, transaction: t, requested: customOrderNumber });

      const normalizedOrderStatus = normalizeOrderStatusKey(status);
      const canonicalMethodLabel = formatPaymentMethodLabel(paymentMethod);
      const explicitPaidInput =
        requestedPaidAmount !== undefined
          ? Number(requestedPaidAmount)
          : requestedAdvanceAmount !== undefined
          ? Number(requestedAdvanceAmount)
          : null;
      const requestedFlag = normalizePaymentStatusLabel(requestedPaymentStatus);
      const initialPaid = round2(
        explicitPaidInput !== null && Number.isFinite(explicitPaidInput)
          ? Math.max(0, explicitPaidInput)
          : requestedFlag === "Paid"
          ? finalOrderTotal
          : 0
      );
      const computedPay = computeOrderAmounts({
        totalAmount: finalOrderTotal,
        paidAmount: initialPaid,
        refundedAmount: 0,
        orderStatus: normalizedOrderStatus,
        currentPaymentStatus: requestedFlag,
      });

      // 4. Save Order Header
      const order = await Order.create(
        {
          owner_id: ownerId,
          shop_id: shopId,
          customer_id: resolvedCustomerId,
          order_number: orderNumber,
          order_date: orderDate ? new Date(orderDate) : new Date(),
          expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
          order_type: orderType,
          payment_method: canonicalMethodLabel,
          payment_status: computedPay.paymentStatus,
          paid_amount: computedPay.paidAmount,
          due_amount: computedPay.dueAmount,
          refunded_amount: 0,
          advance_amount: computedPay.paidAmount,
          shipping_address: shippingAddress || newCustomerInput?.address || null,
          subtotal,
          discount_amount: totalDiscount,
          tax_amount: totalCalculatedTax,
          total_amount: finalOrderTotal,
          status: normalizedOrderStatus,
          remarks: remarks || null,
        },
        { transaction: t }
      );

      if (computedPay.paidAmount > 0) {
        await OrderPaymentTransaction.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            order_id: order.id,
            customer_id: resolvedCustomerId,
            transaction_type: "payment",
            amount: computedPay.paidAmount,
            payment_method: normalizePaymentMethodCode(paymentMethod),
            status: "completed",
            notes: `Initial payment with order #${orderNumber}`,
            actor_type: actorInfo.actorType,
            actor_id: actorInfo.actorId,
            actor_name: actorInfo.actorName,
            transaction_date: order.order_date,
          },
          { transaction: t }
        );
      }

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          from_status: "new",
          to_status: normalizedOrderStatus,
          changed_by_type: actorInfo.actorType,
          changed_by_id: actorInfo.actorId,
          changed_by_name: actorInfo.actorName,
          history_type: "order_status",
          note: `Order created (${formatOrderStatusLabel(normalizedOrderStatus)}, ${computedPay.paymentStatus})`,
        },
        { transaction: t }
      );

      // 5. Save Order Items
      const createdItems = await Promise.all(
        preparedItems.map((pi) =>
          OrderItem.create(
            {
              ...pi,
              order_id: order.id,
            },
            { transaction: t }
          )
        )
      );

      // 6. Create in-app notification (Step 9: Order Notifications)
      try {
        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            recipient_type: "owner",
            recipient_id: ownerId,
            type: "general",
            title: `Order Confirmed: ${orderNumber}`,
            message: `Order #${orderNumber} for ₹${finalOrderTotal} created successfully for customer.`,
            reference_type: "order",
            reference_id: order.id,
            is_read: false,
          },
          { transaction: t }
        );
      } catch (notifErr) {
        // Safe fallback
      }

      return { order, items: createdItems };
    });

    const savedOrder = await Order.findByPk(result.order.id, {
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name"] },
      ],
    });

    return res.status(201).json({
      success: true,
      message: "Order created successfully",
      data: savedOrder,
    });
  } catch (err: any) {
    console.error("❌ createOrder failed:", err);
    return res.status(500).json({ success: false, message: err.message || "Failed to create order" });
  }
}

/**
 * 5. Update Order Status – Strictly validated transitions + history + notification.
 */
export async function updateOrderStatus(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const { id } = req.params;
  const { status, remarks, payment_status, paymentStatus } = req.body;
  const requestedPayStatus = payment_status ?? paymentStatus;

  if (!status && !requestedPayStatus && remarks === undefined) {
    return res.status(400).json({ success: false, message: "status, payment_status or remarks is required" });
  }

  const actorInfo = await resolveActorInfo(req);
  const orList = buildOrderLookupConditions(id, req.body?.orderNumber || req.body?.order_number);
  const orderWhere: any = { owner_id: ownerId, [Op.or]: orList };

  try {
    const order = await Order.findOne({
      where: orderWhere,
      include: [
        { model: Customer, as: "customer" },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const currentStatus = normalizeOrderStatusKey(order.status);
    let statusChanged = false;
    let targetStatus = currentStatus;

    if (status) {
      targetStatus = normalizeOrderStatusKey(status);
      const VALID_STATUSES = [
        "draft",
        "pending",
        "confirmed",
        "processing",
        "ready_for_pickup",
        "dispatched",
        "shipped",
        "delivered",
        "on_hold",
        "returned",
        "cancelled",
        "BILLED",
      ];
      if (!VALID_STATUSES.includes(targetStatus)) {
        return res.status(400).json({
          success: false,
          message: `Invalid order status. Allowed: ${VALID_STATUSES.join(", ")}`,
        });
      }

      if (currentStatus === targetStatus && !req.body.force) {
        return res.status(400).json({
          success: false,
          message: `Duplicate status transition: order is already in "${formatOrderStatusLabel(order.status)}" status`,
        });
      }

      if (!req.body.force && !isPermittedOrderTransition(currentStatus, targetStatus)) {
        return res.status(400).json({
          success: false,
          message: `Invalid status transition: cannot change status from "${formatOrderStatusLabel(order.status)}" to "${formatOrderStatusLabel(targetStatus)}"`,
        });
      }

      if (currentStatus !== targetStatus) {
        statusChanged = true;
      }
    }

    // Validate payment_status transition rules if requested explicitly
    let paymentStatusChanged = false;
    const prevPaySnapshot = withChannel(order);
    const previousPaymentStatus = prevPaySnapshot.payment_status;
    let nextPaymentStatus = previousPaymentStatus;

    if (requestedPayStatus !== undefined) {
      const canBilling =
        (await hasModulePermission(req, "billing", "create")).allowed ||
        (await hasModulePermission(req, "orders", "edit")).allowed;
      if (!canBilling) {
        return res.status(403).json({ success: false, message: "Not authorized to update payment status" });
      }

      const normPay = normalizePaymentStatusLabel(requestedPayStatus);
      if (!normPay) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid payment_status. Allowed: Unpaid, Partially Paid, Paid, Overpaid, Refund Pending, Partially Refunded, Refunded, Failed",
        });
      }

      const paidVal = Number(prevPaySnapshot.paid_amount || 0);
      const refundedVal = Number(prevPaySnapshot.refunded_amount || 0);
      if (normPay === "Refund Pending" && paidVal <= 0.01) {
        return res.status(400).json({
          success: false,
          message: "Cannot mark Refund Pending when no payment has been received",
        });
      }
      if ((normPay === "Paid" || normPay === "Partially Paid" || normPay === "Overpaid") && paidVal <= 0.01) {
        return res.status(400).json({
          success: false,
          message: `Payment Status "${normPay}" must be calculated from an actual payment transaction. Record payment via /payments.`,
        });
      }
      if ((normPay === "Partially Refunded" || normPay === "Refunded") && refundedVal <= 0.01) {
        return res.status(400).json({
          success: false,
          message: `Refund status "${normPay}" requires a separate refund transaction record via /refunds.`,
        });
      }

      // Compute final canonical status from amounts + requested flag (Refund Pending / Failed / Unpaid restore)
      const linkedSale: Sale | null = (order as any).convertedSale
        ? await Sale.findByPk((order as any).convertedSale.id)
        : null;

      if (linkedSale) {
        linkedSale.refund_pending = normPay === "Refund Pending";
        linkedSale.payment_failed = normPay === "Failed";
        linkedSale.payment_status = computeBillPaymentStatus(
          linkedSale.total_amount,
          linkedSale.paid_amount,
          linkedSale.status,
          linkedSale.refunded_amount,
          { refundPending: linkedSale.refund_pending, failed: linkedSale.payment_failed }
        );
        await linkedSale.save();
      }

      const recomputed = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: paidVal,
        refundedAmount: refundedVal,
        orderStatus: targetStatus,
        currentPaymentStatus: normPay,
      });
      nextPaymentStatus = recomputed.paymentStatus;
      order.payment_status = nextPaymentStatus;
      order.paid_amount = recomputed.paidAmount;
      order.due_amount = recomputed.dueAmount;
      order.refunded_amount = recomputed.refundedAmount;
      paymentStatusChanged = nextPaymentStatus !== previousPaymentStatus;
    }

    const previousStatus = order.status;
    if (statusChanged) {
      if (targetStatus === "dispatched") {
        order.dispatched_at = new Date();
      } else if (targetStatus === "shipped") {
        if (!order.delivery_otp) {
          order.delivery_otp = Math.floor(1000 + Math.random() * 9000).toString();
        }
        order.dispatched_at = new Date();
      } else if (targetStatus === "delivered") {
        const inputOtp = req.body.otp ? String(req.body.otp).trim() : null;
        if (order.delivery_otp && !req.body.force && !req.body.overrideReason) {
          if (!inputOtp || inputOtp !== order.delivery_otp) {
            return res.status(400).json({
              success: false,
              message: "Invalid or missing Delivery Handover OTP. Ask customer for 4-digit code.",
            });
          }
        }
        order.delivery_proof = inputOtp === order.delivery_otp ? "OTP_VERIFIED" : "MANUAL_DELIVERY_CONFIRMATION";
        order.delivered_at = new Date();
      }
      order.status = targetStatus;

      // Rule 5: Cancelling/returning NEVER auto-refunds payments; preserve paid_amount & recalculate due_amount = 0.
      const recomputedAfterOrderChange = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: Number(prevPaySnapshot.paid_amount || 0),
        refundedAmount: Number(prevPaySnapshot.refunded_amount || 0),
        orderStatus: targetStatus,
        currentPaymentStatus: order.payment_status,
      });
      order.paid_amount = recomputedAfterOrderChange.paidAmount;
      order.due_amount = recomputedAfterOrderChange.dueAmount;
      order.refunded_amount = recomputedAfterOrderChange.refundedAmount;
      order.payment_status = recomputedAfterOrderChange.paymentStatus;
    }

    if (remarks !== undefined) order.remarks = remarks;
    await order.save();

    if (statusChanged) {
      await OrderStatusHistory.create({
        order_id: order.id,
        from_status: String(previousStatus),
        to_status: targetStatus,
        changed_by_type: actorInfo.actorType,
        changed_by_id: actorInfo.actorId,
        changed_by_name: actorInfo.actorName,
        history_type: "order_status",
        note: remarks || `Order status changed from ${formatOrderStatusLabel(previousStatus)} to ${formatOrderStatusLabel(targetStatus)}`,
      });

      try {
        const labelText = formatOrderStatusLabel(targetStatus);
        const notifMsg =
          targetStatus === "shipped" && order.delivery_otp
            ? `Your order #${order.order_number} is out for delivery! Give OTP ${order.delivery_otp} to delivery person upon arrival.`
            : `Your order #${order.order_number} status has been updated to ${labelText}.`;

        await Notification.create({
          owner_id: ownerId,
          shop_id: order.shop_id,
          recipient_type: "customer",
          recipient_id: order.customer_id,
          type: "order_status_changed",
          title: `Order Status: ${labelText}`,
          message: notifMsg,
          reference_type: "order",
          reference_id: order.id,
          is_read: false,
        });

        await Notification.create({
          owner_id: ownerId,
          shop_id: order.shop_id,
          recipient_type: "owner",
          recipient_id: ownerId,
          type: "order_status_changed",
          title: `Order ${labelText}: ${order.order_number}`,
          message: `Order #${order.order_number} status changed to ${labelText} by ${actorInfo.actorName}.`,
          reference_type: "order",
          reference_id: order.id,
          is_read: false,
        });
      } catch {}
    }

    if (paymentStatusChanged) {
      await OrderStatusHistory.create({
        order_id: order.id,
        from_status: String(previousPaymentStatus),
        to_status: String(nextPaymentStatus),
        changed_by_type: actorInfo.actorType,
        changed_by_id: actorInfo.actorId,
        changed_by_name: actorInfo.actorName,
        history_type: "payment_status",
        note: remarks || `Payment status changed from ${previousPaymentStatus} to ${nextPaymentStatus}`,
      });
    }

    const updated = await Order.findByPk(order.id, {
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name", "address", "phone"] },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: OrderPaymentTransaction, as: "paymentTransactions", required: false },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });

    if (statusChanged) onOrderStatusChanged(updated || order, targetStatus);

    return res.json({
      success: true,
      message: `Order updated (${formatOrderStatusLabel(order.status)} / ${order.payment_status})`,
      data: withChannel(updated),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to update order status" });
  }
}

/**
 * 6. Convert Order to Bill – Strictly ONE-TIME atomic DB transaction:
 *    row lock -> validate not billed -> create Sale + SaleItems -> deduct stock ->
 *    update single CustomerLedger -> mark order BILLED + billed_at.
 */
export async function convertOrderToBill(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const { id } = req.params;
  const { saleId, paidAmount = 0, paymentMethod = "cash", notes } = req.body;

  const orList = buildOrderLookupConditions(id, req.body?.orderNumber || req.body?.order_number);
  const orderWhere: any = { owner_id: ownerId, [Op.or]: orList };

  const actorInfo = await resolveActorInfo(req);
  const actorType = actorInfo.actorType;
  const actorId = actorInfo.actorId;
  const normalizedMethod = normalizePaymentMethodCode(paymentMethod) as PaymentMethod;

  try {
    const conversionResult = await sequelize.transaction(async (t) => {
      // Lock the Order row first without outer-join includes (PostgreSQL FOR UPDATE safe)
      const order = await Order.findOne({
        where: orderWhere,
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!order) {
        throw Object.assign(new Error("Order not found"), { status: 404 });
      }

      const normStatus = String(order.status || "").trim().toUpperCase();
      if (
        normStatus === "BILLED" ||
        normStatus === "CONVERTED_TO_BILL" ||
        order.converted_sale_id ||
        order.billed_bill_id
      ) {
        throw Object.assign(new Error("Order has already been converted to a bill"), {
          status: 409,
          code: "ORDER_ALREADY_BILLED",
          billedBillId: order.billed_bill_id || order.converted_sale_id,
        });
      }

      if (normStatus === "CANCELLED") {
        throw Object.assign(new Error("Cannot convert a cancelled order into a bill"), { status: 400 });
      }

      const currentStatusLower = String(order.status || "").trim().toLowerCase();
      if (currentStatusLower !== "delivered") {
        throw Object.assign(
          new Error(
            `Order #${order.order_number} must be in "Delivered" status to convert to a bill (current status is "${order.status}"). Please update the order status to Delivered first.`
          ),
          { status: 400, code: "ORDER_NOT_DELIVERED" }
        );
      }

      const existingLinkedSale = await Sale.findOne({
        where: { order_id: order.id },
        transaction: t,
      });
      if (existingLinkedSale) {
        throw Object.assign(new Error("Order has already been converted to a bill"), {
          status: 409,
          code: "ORDER_ALREADY_BILLED",
          billedBillId: existingLinkedSale.id,
        });
      }

      const now = new Date();
      const prevStatus = String(order.status);

      // Legacy path: linking an already-created Sale inside same atomic transaction
      if (saleId) {
        const existingSale = await Sale.findOne({
          where: { id: Number(saleId), owner_id: ownerId },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (!existingSale) {
          throw Object.assign(new Error("Linked sale not found"), { status: 404 });
        }
        if (existingSale.order_id && Number(existingSale.order_id) !== Number(order.id)) {
          throw Object.assign(new Error("This bill is already linked to another order"), { status: 409 });
        }
        existingSale.order_id = order.id;
        await existingSale.save({ transaction: t });

        order.status = "BILLED";
        order.converted_sale_id = existingSale.id;
        order.billed_bill_id = existingSale.id;
        order.billed_at = now;
        await order.save({ transaction: t });

        await OrderStatusHistory.create(
          {
            order_id: order.id,
            from_status: prevStatus,
            to_status: "BILLED",
            changed_by_type: actorType,
            changed_by_id: actorId,
            note: `Linked to bill #${existingSale.invoice_number}`,
          },
          { transaction: t }
        );

        return { order, sale: existingSale };
      }

      const items = await OrderItem.findAll({
        where: { order_id: order.id },
        order: [["id", "ASC"]],
        transaction: t,
      });
      if (items.length === 0) {
        throw Object.assign(new Error("Cannot convert an order with no items"), { status: 400 });
      }

      const shopId = order.shop_id;
      const invoiceNumber = await nextInvoiceNumber({ ownerId, shopId, transaction: t });

      const orderTotal = round2(Number(order.total_amount || 0));
      const existingPaid = round2(Math.max(Number(order.paid_amount || 0), Number(order.advance_amount || 0)));
      let requestedPaid = round2(Number(paidAmount || 0));
      if ((req.body.paymentStatus === "PAID" || req.body.payment_status === "PAID") && requestedPaid === 0) {
        requestedPaid = orderTotal;
      }

      const paid = Math.max(requestedPaid, existingPaid);
      const due = Math.max(0, round2(orderTotal - paid));
      const finalDue = due <= 0.01 ? 0 : due;
      const saleStatus = computeSaleStatus(orderTotal, paid);
      const existingRefunded = round2(Number(order.refunded_amount || 0));
      const salePaymentStatus = computeBillPaymentStatus(orderTotal, paid, saleStatus, existingRefunded);

      // Create Sale header linked to Order via order_id FK
      const sale = await Sale.create(
        {
          owner_id: ownerId,
          shop_id: shopId,
          customer_id: order.customer_id,
          order_id: order.id,
          invoice_number: invoiceNumber,
          invoice_date: now,
          subtotal: order.subtotal,
          discount_amount: order.discount_amount,
          tax_amount: order.tax_amount,
          total_amount: orderTotal,
          paid_amount: paid,
          due_amount: finalDue,
          payment_method: normalizedMethod,
          is_emi: false,
          status: saleStatus,
          payment_status: salePaymentStatus,
          notes: notes || `Converted from Order #${order.order_number}`,
          actor_type: actorType,
          actor_id: actorId,
        },
        { transaction: t }
      );

      // Create SaleItems + deduct stock
      for (const item of items) {
        let resolvedProductId = item.product_id;
        if (!resolvedProductId) {
          const skuVal = String(item.sku || "").trim();
          const nameVal = String(item.product_name || "").trim();
          const orConditions: any[] = [];
          if (skuVal) orConditions.push({ sku: skuVal });
          if (nameVal) orConditions.push({ name: nameVal });
          if (orConditions.length > 0) {
            const foundP = await Product.findOne({
              where: { owner_id: ownerId, [Op.or]: orConditions },
              transaction: t,
            });
            if (foundP) {
              resolvedProductId = foundP.id;
              item.product_id = foundP.id;
              await item.save({ transaction: t });
            }
          }
        }

        // If still no product_id found, create/find a product so SaleItem NOT NULL constraint is satisfied
        if (!resolvedProductId) {
          let fallbackProduct = await Product.findOne({
            where: { owner_id: ownerId, name: item.product_name || "Custom Item" },
            transaction: t,
          });
          if (!fallbackProduct) {
            fallbackProduct = await Product.create(
              {
                owner_id: ownerId,
                name: item.product_name || "Custom Item",
                sku: item.sku || `SKU-${Date.now()}`,
                selling_price: Number(item.rate || 0),
                purchase_price: Number(item.rate || 0),
                mrp: Number(item.rate || 0),
                status: "active",
              },
              { transaction: t }
            );
          }
          resolvedProductId = fallbackProduct.id;
          item.product_id = fallbackProduct.id;
          await item.save({ transaction: t });
        }

        await SaleItem.create(
          {
            sale_id: sale.id,
            product_id: resolvedProductId,
            product_name: item.product_name,
            sku: item.sku,
            quantity: item.quantity,
            rate: item.rate,
            discount_percent: item.discount_percent,
            discount_amount: round2((Number(item.rate) * Number(item.quantity) * Number(item.discount_percent || 0)) / 100),
            tax_percent: item.gst_percent || 0,
            tax_amount: item.tax_amount || 0,
            total_amount: item.amount,
          },
          { transaction: t }
        );

        if (resolvedProductId) {
          await recordStockMovement({
            ownerId,
            shopId,
            productId: resolvedProductId,
            type: "sale",
            quantity: item.quantity,
            actorType,
            actorId,
            referenceType: "Sale",
            referenceId: sale.id,
            notes: `Converted from Order ${order.order_number}`,
            allowNegative: true,
            externalTransaction: t,
          });
        }
      }

      // Ledger debit for full bill amount
      if (orderTotal > 0) {
        await recordLedgerEntry({
          ownerId,
          shopId,
          customerId: order.customer_id,
          saleId: sale.id,
          entryType: "debit",
          amount: orderTotal,
          referenceType: "Sale",
          referenceId: sale.id,
          description: `Sale ${invoiceNumber} (from Order ${order.order_number})`,
          actorType,
          actorId,
          entryDate: sale.invoice_date,
          externalTransaction: t,
        });
      }

      // Single Ledger credit if paid > 0 (net impact = 0 when paid === orderTotal)
      if (paid > 0) {
        const receiptCode = await nextPaymentCode(ownerId, t);
        await recordLedgerEntry({
          ownerId,
          shopId,
          customerId: order.customer_id,
          saleId: sale.id,
          entryType: "credit",
          amount: paid,
          referenceType: "SalePayment",
          referenceId: sale.id,
          referenceCode: receiptCode,
          paymentMethod: normalizedMethod,
          description: `Payment for ${invoiceNumber}`,
          actorType,
          actorId,
          entryDate: now,
          externalTransaction: t,
        });
      }

      // Link prior OrderPaymentTransaction rows to this Sale and log any additional billing payment
      await OrderPaymentTransaction.update(
        { sale_id: sale.id },
        { where: { order_id: order.id }, transaction: t }
      );
      if (paid > existingPaid + 0.01) {
        await OrderPaymentTransaction.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            order_id: order.id,
            sale_id: sale.id,
            customer_id: order.customer_id,
            transaction_type: "payment",
            amount: round2(paid - existingPaid),
            payment_method: normalizedMethod,
            status: "completed",
            notes: notes || `Payment upon converting order #${order.order_number} to Bill #${invoiceNumber}`,
            actor_type: actorType,
            actor_id: actorId,
            actor_name: actorInfo.actorName,
            transaction_date: now,
          },
          { transaction: t }
        );
      }

      // Update order status strictly to BILLED with conversion timestamp
      const computedConvertedPay = computeOrderAmounts({
        totalAmount: orderTotal,
        paidAmount: paid,
        refundedAmount: existingRefunded,
        orderStatus: "BILLED",
        currentPaymentStatus: order.payment_status,
      });
      order.status = "BILLED";
      order.payment_method = formatPaymentMethodLabel(normalizedMethod);
      order.paid_amount = computedConvertedPay.paidAmount;
      order.due_amount = computedConvertedPay.dueAmount;
      order.refunded_amount = computedConvertedPay.refundedAmount;
      order.payment_status = computedConvertedPay.paymentStatus;
      order.converted_sale_id = sale.id;
      order.billed_bill_id = sale.id;
      order.billed_at = now;
      await order.save({ transaction: t });

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          from_status: prevStatus,
          to_status: "BILLED",
          changed_by_type: actorType,
          changed_by_id: actorId,
          changed_by_name: actorInfo.actorName,
          history_type: "order_status",
          note: `Converted to Bill #${invoiceNumber}`,
        },
        { transaction: t }
      );

      try {
        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            recipient_type: "customer",
            recipient_id: order.customer_id,
            type: "bill_created",
            title: `Bill Generated: ${invoiceNumber}`,
            message: `Your order #${order.order_number} has been billed (Invoice #${invoiceNumber}, Total: ₹${orderTotal}).`,
            reference_type: "sale",
            reference_id: sale.id,
            is_read: false,
          },
          { transaction: t }
        );

        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            recipient_type: "owner",
            recipient_id: ownerId,
            type: "bill_created",
            title: `Order Converted: ${invoiceNumber}`,
            message: `Order #${order.order_number} converted to Invoice #${invoiceNumber} (Total: ₹${orderTotal}).`,
            reference_type: "sale",
            reference_id: sale.id,
            is_read: false,
          },
          { transaction: t }
        );
      } catch {}

      return { order, sale };
    });

    const [refreshedOrder, refreshedBill] = await Promise.all([
      Order.findByPk(conversionResult.order.id, {
        include: [
          { model: OrderItem, as: "items" },
          { model: Customer, as: "customer" },
          { model: Shop, as: "shop", attributes: ["id", "name", "address", "phone"] },
          { model: OrderStatusHistory, as: "statusHistory" },
        ],
      }),
      Sale.findByPk(conversionResult.sale.id, {
        include: [
          { model: SaleItem, as: "items" },
          { model: Customer, as: "customer" },
          { model: Shop, as: "shop" },
          { model: CustomerLedger, as: "payments", required: false },
        ],
      }),
    ]);

    // Asynchronously dispatch bill email & receipt confirmation after DB commit
    const targetBill = refreshedBill || conversionResult.sale;
    if (targetBill && targetBill.customer_id) {
      onInvoiceCreated(targetBill);
      if (Number(targetBill.paid_amount) > 0) {
        onPaymentReceived({
          ownerId,
          shopId: targetBill.shop_id,
          customerId: targetBill.customer_id,
          amount: Number(targetBill.paid_amount),
          saleId: targetBill.id,
          invoiceNumber: targetBill.invoice_number,
          balance: Number((targetBill as any).customer?.current_balance ?? targetBill.due_amount),
        });
      }
    }
    if (targetBill && targetBill.customer_id) {
      setImmediate(async () => {
        try {
          const tbAny = targetBill as any;
          const itemSummaries = (tbAny.items || []).map((it: any) => ({
            productName: it.product_name,
            quantity: Number(it.quantity),
            rate: Number(it.rate),
            totalAmount: Number(it.total_amount),
          }));

          await sendBillEmail({
            ownerId,
            shopId: targetBill.shop_id || 1,
            customerId: targetBill.customer_id,
            customerEmail: tbAny.customer?.email,
            customerName: tbAny.customer?.name,
            invoiceNumber: targetBill.invoice_number,
            totalAmount: Number(targetBill.total_amount),
            paidAmount: Number(targetBill.paid_amount),
            dueAmount: Number(targetBill.due_amount),
            paymentStatus: targetBill.payment_status || targetBill.status,
            invoiceDate: targetBill.invoice_date,
            items: itemSummaries,
          });

          if (Number(targetBill.paid_amount) > 0) {
            await sendPaymentReceiptEmail({
              ownerId,
              shopId: targetBill.shop_id || 1,
              customerId: targetBill.customer_id,
              customerEmail: tbAny.customer?.email,
              customerName: tbAny.customer?.name,
              receiptCode: undefined,
              amount: Number(targetBill.paid_amount),
              paymentMethod: targetBill.payment_method,
              paymentDate: targetBill.invoice_date,
              invoiceNumber: targetBill.invoice_number,
              currentBalance: Number(tbAny.customer?.current_balance ?? targetBill.due_amount),
            });
          }
        } catch (mailErr: any) {
          console.warn("[MAIL TRIGGER WARN] Failed to dispatch order-to-bill email triggers:", mailErr.message);
        }
      });
    }

    return res.status(201).json({
      success: true,
      message: "Order successfully converted to bill",
      data: {
        order: refreshedOrder || conversionResult.order,
        bill: refreshedBill || conversionResult.sale,
      },
    });
  } catch (err: any) {
    const pgCode = err?.original?.code || err?.parent?.code || err?.code;
    if (pgCode === "23505" || err?.name === "SequelizeUniqueConstraintError") {
      return res.status(409).json({
        success: false,
        code: "ORDER_ALREADY_BILLED",
        message: "Order has already been converted to a bill",
      });
    }
    const statusCode = err.status || 500;
    return res.status(statusCode).json({
      success: false,
      code: err.code,
      message: err.message || "Failed to convert order",
      data: err.billedBillId ? { billedBillId: err.billedBillId } : undefined,
      shortLines: err.shortLines,
    });
  }
}

/**
 * Verify delivery proof OTP and mark order delivered (Feature 266)
 * POST /api/orders/:id/verify-delivery
 */
export async function verifyOrderDelivery(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const { id } = req.params;
    const { otp, overrideReason } = req.body;

    const orList = buildOrderLookupConditions(id);
    const order = await Order.findOne({
      where: { owner_id: ownerId, [Op.or]: orList },
      include: [{ model: Customer, as: "customer" }],
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const cleanOtp = otp ? String(otp).trim() : "";
    if (order.delivery_otp && !overrideReason) {
      if (cleanOtp !== order.delivery_otp) {
        return res.status(400).json({
          success: false,
          message: "Incorrect Delivery OTP. Please ask recipient for the code shown in their app.",
        });
      }
    }

    const previousStatus = order.status;
    order.status = "delivered";
    order.delivery_proof = cleanOtp === order.delivery_otp ? "OTP_VERIFIED" : `OVERRIDE: ${overrideReason || "Manual"}`;
    order.delivered_at = new Date();
    await order.save();

    await OrderStatusHistory.create({
      order_id: order.id,
      from_status: String(previousStatus),
      to_status: "delivered",
      changed_by_type: req.auth!.isOwner ? "owner" : "employee",
      changed_by_id: req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || req.auth!.ownerId),
      note: cleanOtp === order.delivery_otp ? "Delivered successfully with verified recipient OTP" : `Delivered with override: ${overrideReason}`,
    });

    return res.json({
      success: true,
      message: "Order successfully delivered & verified!",
      data: order,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to verify delivery" });
  }
}

/**
 * Generate Shipping Label and Thermal Packing Slip Data (Feature 269)
 * GET /api/orders/:id/shipping-label
 */
export async function getShippingLabel(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const { id } = req.params;

    const orList = buildOrderLookupConditions(id);
    const order = await Order.findOne({
      where: { owner_id: ownerId, [Op.or]: orList },
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop" },
      ],
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const shop = (order as any).shop || {};
    const customer = (order as any).customer || {};
    const items = (order as any).items || [];

    const labelData = {
      orderId: order.id,
      orderNumber: order.order_number,
      orderDate: order.order_date,
      orderType: order.order_type || "Standard Delivery",
      deliverySlot: order.delivery_slot || "Standard Slot",
      preferredDeliveryDate: order.preferred_delivery_date || null,
      paymentMethod: order.payment_method || "Cash on delivery",
      paymentStatus: order.payment_status || "UNPAID",
      totalAmount: Number(order.total_amount || 0),
      remarks: order.remarks,
      deliveryOtp: order.delivery_otp || null,
      deliveryOtpRequired: Boolean(order.delivery_otp),
      fromShop: {
        name: shop.name || "NSYU Store",
        address: shop.address || "Main Market",
        phone: shop.phone || "",
        gstin: shop.settings?.gstin || shop.gstin || null,
      },
      toCustomer: {
        name: customer.name || "Customer",
        phone: customer.phone || "",
        shippingAddress: order.shipping_address || customer.address || "Store Pickup",
      },
      items: items.map((item: any) => ({
        name: item.product_name,
        sku: item.sku || "—",
        quantity: item.quantity,
        rate: Number(item.rate || 0),
        amount: Number(item.amount || 0),
      })),
      totalPieces: items.reduce((sum: number, i: any) => sum + Number(i.quantity || 1), 0),
    };

    return res.json({
      success: true,
      data: labelData,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to generate shipping label" });
  }
}

/**
 * 7. Record an Order Payment Transaction (Full, Partial, Overpayment, or Failed Attempt)
 *    Computes paid_amount, due_amount, and Payment Status purely from transactions.
 *    Syncs linked Sale & CustomerLedger when billed.
 */
export async function recordOrderPayment(req: Request, res: Response) {
  const canPay =
    (await hasModulePermission(req, "billing", "create")).allowed ||
    (await hasModulePermission(req, "orders", "edit")).allowed;
  if (!canPay) {
    return res.status(403).json({ success: false, message: "Not authorized to record payments" });
  }

  const ownerId = req.auth!.ownerId;
  const { id } = req.params;
  const { amount, paymentMethod, payment_method, referenceNumber, reference_number, notes, status = "completed", transactionDate } = req.body;
  const numAmount = round2(Number(amount || 0));
  const txStatus = String(status || "completed").toLowerCase();

  if (txStatus !== "failed" && (!numAmount || numAmount <= 0)) {
    return res.status(400).json({ success: false, message: "Payment amount must be greater than zero" });
  }

  const methodCode = normalizePaymentMethodCode(paymentMethod ?? payment_method ?? "cash");
  const methodLabel = formatPaymentMethodLabel(methodCode);
  const actorInfo = await resolveActorInfo(req);
  const orList = buildOrderLookupConditions(id);

  try {
    const updatedOrderId = await sequelize.transaction(async (t) => {
      const order = await Order.findOne({
        where: { owner_id: ownerId, [Op.or]: orList },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!order) throw Object.assign(new Error("Order not found"), { status: 404 });

      const currentPaid = round2(Math.max(Number(order.paid_amount || 0), Number(order.advance_amount || 0)));
      const currentRefunded = round2(Number(order.refunded_amount || 0));
      const prevPayStatus = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: currentPaid,
        refundedAmount: currentRefunded,
        orderStatus: order.status,
        currentPaymentStatus: order.payment_status,
      }).paymentStatus;

      const linkedSaleId = order.billed_bill_id || order.converted_sale_id || null;
      const now = transactionDate ? new Date(transactionDate) : new Date();

      await OrderPaymentTransaction.create(
        {
          owner_id: ownerId,
          shop_id: order.shop_id,
          order_id: order.id,
          sale_id: linkedSaleId,
          customer_id: order.customer_id,
          transaction_type: "payment",
          amount: Math.max(0, numAmount),
          payment_method: methodCode,
          reference_number: (referenceNumber ?? reference_number ?? null) || null,
          status: txStatus === "failed" ? "failed" : "completed",
          notes: notes || null,
          actor_type: actorInfo.actorType,
          actor_id: actorInfo.actorId,
          actor_name: actorInfo.actorName,
          transaction_date: now,
        },
        { transaction: t }
      );

      const newPaid = txStatus === "failed" ? currentPaid : round2(currentPaid + numAmount);
      const explicitFlag = txStatus === "failed" ? "Failed" : null;
      const computed = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: newPaid,
        refundedAmount: currentRefunded,
        orderStatus: order.status,
        currentPaymentStatus: explicitFlag,
      });

      order.payment_method = methodLabel;
      order.paid_amount = computed.paidAmount;
      order.due_amount = computed.dueAmount;
      order.advance_amount = computed.paidAmount;
      order.payment_status = computed.paymentStatus;
      await order.save({ transaction: t });

      if (linkedSaleId) {
        const sale = await Sale.findByPk(linkedSaleId, { transaction: t, lock: t.LOCK.UPDATE });
        if (sale) {
          if (txStatus !== "failed") {
            const receiptCode = await nextPaymentCode(ownerId, t);
            await recordLedgerEntry({
              ownerId,
              shopId: sale.shop_id,
              customerId: sale.customer_id,
              saleId: sale.id,
              entryType: "credit",
              amount: numAmount,
              referenceType: "SalePayment",
              referenceId: sale.id,
              referenceCode: (referenceNumber ?? reference_number) || receiptCode,
              paymentMethod: methodCode,
              notes: notes || `Payment for Order #${order.order_number}`,
              description: `Payment for ${sale.invoice_number} (${methodLabel})`,
              actorType: actorInfo.actorType,
              actorId: actorInfo.actorId,
              entryDate: now,
              externalTransaction: t,
            });
            sale.paid_amount = computed.paidAmount;
            sale.due_amount = Math.max(0, round2(Number(sale.total_amount || 0) - computed.paidAmount));
            sale.status = computeSaleStatus(Number(sale.total_amount || 0), computed.paidAmount);
            sale.payment_method = methodCode as PaymentMethod;
            sale.payment_failed = false;
            sale.refund_pending = false;
          } else {
            sale.payment_failed = computed.paidAmount <= 0.01;
          }
          sale.payment_status = computeBillPaymentStatus(
            Number(sale.total_amount || 0),
            Number(sale.paid_amount || 0),
            sale.status,
            Number(sale.refunded_amount || 0),
            { refundPending: sale.refund_pending, failed: sale.payment_failed }
          );
          await sale.save({ transaction: t });
        }
      }

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          from_status: prevPayStatus,
          to_status: computed.paymentStatus,
          changed_by_type: actorInfo.actorType,
          changed_by_id: actorInfo.actorId,
          changed_by_name: actorInfo.actorName,
          history_type: "payment_status",
          note:
            txStatus === "failed"
              ? `Payment attempt failed (${methodLabel}${notes ? `: ${notes}` : ""})`
              : `Received ₹${numAmount} via ${methodLabel}${(referenceNumber ?? reference_number) ? ` (Ref: ${referenceNumber ?? reference_number})` : ""}`,
        },
        { transaction: t }
      );

      return order.id;
    });

    const refreshed = await Order.findByPk(updatedOrderId, {
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name", "address", "phone"] },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: OrderPaymentTransaction, as: "paymentTransactions" },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });

    return res.status(201).json({
      success: true,
      message:
        txStatus === "failed"
          ? "Failed payment attempt recorded"
          : `Payment of ₹${numAmount} recorded (${withChannel(refreshed).payment_status})`,
      data: withChannel(refreshed),
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Failed to record payment" });
  }
}

/**
 * 8. Record a Refund Transaction or mark Refund Pending.
 *    Refunds always create separate transaction records and calculate Partially Refunded / Refunded.
 */
export async function recordOrderRefund(req: Request, res: Response) {
  const canRefund =
    (await hasModulePermission(req, "billing", "create")).allowed ||
    (await hasModulePermission(req, "orders", "edit")).allowed;
  if (!canRefund) {
    return res.status(403).json({ success: false, message: "Not authorized to record refunds" });
  }

  const ownerId = req.auth!.ownerId;
  const { id } = req.params;
  const { amount, paymentMethod, payment_method, referenceNumber, reference_number, notes, markPending, transactionDate } = req.body;
  const numAmount = round2(Number(amount || 0));
  const methodCode = normalizePaymentMethodCode(paymentMethod ?? payment_method ?? "cash");
  const methodLabel = formatPaymentMethodLabel(methodCode);
  const actorInfo = await resolveActorInfo(req);
  const orList = buildOrderLookupConditions(id);

  try {
    const updatedOrderId = await sequelize.transaction(async (t) => {
      const order = await Order.findOne({
        where: { owner_id: ownerId, [Op.or]: orList },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!order) throw Object.assign(new Error("Order not found"), { status: 404 });

      const currentPaid = round2(Math.max(Number(order.paid_amount || 0), Number(order.advance_amount || 0)));
      const currentRefunded = round2(Number(order.refunded_amount || 0));
      const availableToRefund = Math.max(0, round2(currentPaid - currentRefunded));

      if (currentPaid <= 0.01) {
        throw Object.assign(new Error("Cannot initiate or record a refund when no payment has been received"), { status: 400 });
      }

      const prevPayStatus = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: currentPaid,
        refundedAmount: currentRefunded,
        orderStatus: order.status,
        currentPaymentStatus: order.payment_status,
      }).paymentStatus;

      const linkedSaleId = order.billed_bill_id || order.converted_sale_id || null;
      const now = transactionDate ? new Date(transactionDate) : new Date();

      if (markPending) {
        const computed = computeOrderAmounts({
          totalAmount: Number(order.total_amount || 0),
          paidAmount: currentPaid,
          refundedAmount: currentRefunded,
          orderStatus: order.status,
          currentPaymentStatus: "Refund Pending",
        });
        order.payment_status = computed.paymentStatus;
        await order.save({ transaction: t });

        if (linkedSaleId) {
          const sale = await Sale.findByPk(linkedSaleId, { transaction: t, lock: t.LOCK.UPDATE });
          if (sale) {
            sale.refund_pending = true;
            sale.payment_status = computeBillPaymentStatus(
              Number(sale.total_amount || 0),
              Number(sale.paid_amount || 0),
              sale.status,
              Number(sale.refunded_amount || 0),
              { refundPending: true, failed: false }
            );
            await sale.save({ transaction: t });
          }
        }

        await OrderStatusHistory.create(
          {
            order_id: order.id,
            from_status: prevPayStatus,
            to_status: computed.paymentStatus,
            changed_by_type: actorInfo.actorType,
            changed_by_id: actorInfo.actorId,
            changed_by_name: actorInfo.actorName,
            history_type: "payment_status",
            note: notes || `Refund initiated / marked as Refund Pending`,
          },
          { transaction: t }
        );
        return order.id;
      }

      if (!numAmount || numAmount <= 0) {
        throw Object.assign(new Error("Refund amount must be greater than zero"), { status: 400 });
      }
      if (numAmount > availableToRefund + 0.01) {
        throw Object.assign(
          new Error(`Refund amount ₹${numAmount} exceeds refundable paid balance of ₹${availableToRefund}`),
          { status: 400 }
        );
      }

      await OrderPaymentTransaction.create(
        {
          owner_id: ownerId,
          shop_id: order.shop_id,
          order_id: order.id,
          sale_id: linkedSaleId,
          customer_id: order.customer_id,
          transaction_type: "refund",
          amount: numAmount,
          payment_method: methodCode,
          reference_number: (referenceNumber ?? reference_number ?? null) || null,
          status: "completed",
          notes: notes || `Refund issued for order #${order.order_number}`,
          actor_type: actorInfo.actorType,
          actor_id: actorInfo.actorId,
          actor_name: actorInfo.actorName,
          transaction_date: now,
        },
        { transaction: t }
      );

      const newRefunded = round2(currentRefunded + numAmount);
      const computed = computeOrderAmounts({
        totalAmount: Number(order.total_amount || 0),
        paidAmount: currentPaid,
        refundedAmount: newRefunded,
        orderStatus: order.status,
      });

      order.refunded_amount = computed.refundedAmount;
      order.payment_status = computed.paymentStatus;
      order.due_amount = computed.dueAmount;
      await order.save({ transaction: t });

      if (linkedSaleId) {
        const sale = await Sale.findByPk(linkedSaleId, { transaction: t, lock: t.LOCK.UPDATE });
        if (sale) {
          if (sale.customer_id) {
            await recordLedgerEntry({
              ownerId,
              shopId: sale.shop_id,
              customerId: sale.customer_id,
              saleId: sale.id,
              entryType: "debit",
              amount: numAmount,
              referenceType: "OrderRefund",
              referenceId: order.id,
              referenceCode: (referenceNumber ?? reference_number) || undefined,
              paymentMethod: methodCode,
              notes: notes || `Refund payout for Order #${order.order_number}`,
              description: `Refund for ${sale.invoice_number} via ${methodLabel}`,
              actorType: actorInfo.actorType,
              actorId: actorInfo.actorId,
              entryDate: now,
              externalTransaction: t,
            });
          }
          sale.refunded_amount = newRefunded;
          sale.refund_pending = false;
          sale.payment_status = computeBillPaymentStatus(
            Number(sale.total_amount || 0),
            Number(sale.paid_amount || 0),
            sale.status,
            newRefunded
          );
          await sale.save({ transaction: t });
        }
      }

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          from_status: prevPayStatus,
          to_status: computed.paymentStatus,
          changed_by_type: actorInfo.actorType,
          changed_by_id: actorInfo.actorId,
          changed_by_name: actorInfo.actorName,
          history_type: "payment_status",
          note: `Refunded ₹${numAmount} via ${methodLabel}${(referenceNumber ?? reference_number) ? ` (Ref: ${referenceNumber ?? reference_number})` : ""}`,
        },
        { transaction: t }
      );

      return order.id;
    });

    const refreshed = await Order.findByPk(updatedOrderId, {
      include: [
        { model: OrderItem, as: "items" },
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name", "address", "phone"] },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: OrderPaymentTransaction, as: "paymentTransactions" },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });

    return res.status(201).json({
      success: true,
      message: markPending
        ? "Order payment marked as Refund Pending"
        : `Refund of ₹${numAmount} recorded (${withChannel(refreshed).payment_status})`,
      data: withChannel(refreshed),
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Failed to process refund" });
  }
}

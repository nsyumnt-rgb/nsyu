import { Request, Response } from "express";
import { Order, OrderReturnRequest, Shop } from "../models";

/**
 * POST /api/customer-portal/orders/:orderId/returns
 * Customer initiates a Return or Replacement request for an order.
 */
export async function createOrderReturnRequest(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const orderId = Number(req.params.orderId);
    const { requestType, reason, itemDetails, customerComments, imageUrl } = req.body;

    if (!orderId) {
      return res.status(400).json({ success: false, message: "Valid orderId is required" });
    }

    const order = await Order.findOne({
      where: { id: orderId, customer_id: customerId },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found or does not belong to your account" });
    }

    if (!["return", "replacement"].includes(requestType)) {
      return res.status(400).json({ success: false, message: "requestType must be 'return' or 'replacement'" });
    }

    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: "Reason for return/replacement is required" });
    }

    if (!itemDetails || !Array.isArray(itemDetails) || itemDetails.length === 0) {
      return res.status(400).json({ success: false, message: "At least one item must be selected for return" });
    }

    // Calculate requested refund amount
    const totalRefundRequested = itemDetails.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);

    const returnRequest = await OrderReturnRequest.create({
      order_id: orderId,
      shop_id: order.shop_id,
      customer_id: customerId,
      request_type: requestType,
      reason: String(reason).trim() as any,
      item_details: itemDetails,
      customer_comments: customerComments ? String(customerComments).trim() : null,
      image_url: imageUrl ? String(imageUrl).trim() : null,
      status: "requested",
      refund_amount: totalRefundRequested > 0 ? totalRefundRequested : null,
    });

    return res.status(201).json({
      success: true,
      message: `Your ${requestType} request has been submitted to the merchant for review.`,
      data: returnRequest,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to submit return request" });
  }
}

/**
 * GET /api/customer-portal/orders/:orderId/returns
 * Fetches all return requests for a given order.
 */
export async function getOrderReturnRequests(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const orderId = Number(req.params.orderId);

    const order = await Order.findOne({ where: { id: orderId, customer_id: customerId } });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const requests = await OrderReturnRequest.findAll({
      where: { order_id: orderId },
      order: [["created_at", "DESC"]],
    });

    return res.json({ success: true, data: requests });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load returns" });
  }
}

/**
 * GET /api/customer-portal/returns
 * Lists all returns submitted by the logged-in customer.
 */
export async function listCustomerReturns(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;

    const returns = await OrderReturnRequest.findAll({
      where: { customer_id: customerId },
      include: [
        { model: Order, as: "order", attributes: ["id", "order_number", "order_date", "total_amount"] },
      ],
      order: [["created_at", "DESC"]],
    });

    return res.json({ success: true, data: returns });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list returns" });
  }
}

import { Request, Response } from "express";
import { CustomerSupportTicket, Customer, Order, Shop } from "../models";
import { portalCustomer } from "../utils/portalCustomer";

function generateTicketNumber(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `TKT-${year}-${rand}`;
}

/**
 * Customer: Create a support ticket.
 * POST /api/customer-portal/tickets
 */
export async function createCustomerTicket(req: Request, res: Response) {
  try {
    const customer = await portalCustomer(req);
    if (!customer?.id) {
      return res.status(401).json({ success: false, message: "Customer authentication required" });
    }

    const { subject, category, message, priority, orderId, shopId } = req.body;

    if (!subject || !String(subject).trim()) {
      return res.status(400).json({ success: false, message: "Subject is required" });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: "Message is required" });
    }

    // Default shop to customer's assigned shop or order's shop
    let targetShopId = shopId ? Number(shopId) : customer.shop_id || customer.shopId;
    if (orderId && !targetShopId) {
      const ord = await Order.findByPk(Number(orderId));
      if (ord) targetShopId = ord.shop_id;
    }

    if (!targetShopId) {
      const firstShop = await Shop.findOne();
      targetShopId = firstShop ? firstShop.id : 1;
    }

    const ticketNumber = generateTicketNumber();
    const initialMessage = {
      sender: "customer" as const,
      senderName: customer.name || "Customer",
      text: String(message).trim(),
      timestamp: new Date().toISOString(),
    };

    const ticket = await CustomerSupportTicket.create({
      ticket_number: ticketNumber,
      shop_id: targetShopId,
      customer_id: customer.id,
      customer_name: customer.name || "Customer",
      customer_phone: customer.phone || null,
      customer_email: customer.email || null,
      order_id: orderId ? Number(orderId) : null,
      category: category || "general",
      priority: priority || "medium",
      status: "open",
      subject: String(subject).trim(),
      message: String(message).trim(),
      messages: [initialMessage],
    });

    return res.status(201).json({
      success: true,
      message: `Support ticket ${ticketNumber} created successfully!`,
      data: ticket,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not create support ticket" });
  }
}

/**
 * Customer: List own support tickets.
 * GET /api/customer-portal/tickets
 */
export async function listCustomerTickets(req: Request, res: Response) {
  try {
    const customer = await portalCustomer(req);
    if (!customer?.id) {
      return res.status(401).json({ success: false, message: "Customer authentication required" });
    }

    const tickets = await CustomerSupportTicket.findAll({
      where: { customer_id: customer.id },
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: tickets,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not list tickets" });
  }
}

/**
 * Customer: Get ticket details and conversation thread.
 * GET /api/customer-portal/tickets/:id
 */
export async function getCustomerTicketDetail(req: Request, res: Response) {
  try {
    const customer = await portalCustomer(req);
    const { id } = req.params;

    const ticket = await CustomerSupportTicket.findOne({
      where: { id: Number(id), customer_id: customer.id },
      include: [
        { model: Shop, as: "shop", attributes: ["id", "name", "code", "phone", "email"] },
      ],
    });

    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found" });
    }

    return res.json({
      success: true,
      data: ticket,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load ticket detail" });
  }
}

/**
 * Customer: Add reply to ticket thread.
 * POST /api/customer-portal/tickets/:id/reply
 */
export async function replyCustomerTicket(req: Request, res: Response) {
  try {
    const customer = await portalCustomer(req);
    const { id } = req.params;
    const { text } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({ success: false, message: "Reply message cannot be empty" });
    }

    const ticket = await CustomerSupportTicket.findOne({
      where: { id: Number(id), customer_id: customer.id },
    });

    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found" });
    }

    const msgs = (ticket.messages as any[]) || [];
    msgs.push({
      sender: "customer",
      senderName: customer.name || "Customer",
      text: String(text).trim(),
      timestamp: new Date().toISOString(),
    });

    // If ticket was resolved or closed, customer reply reopens it
    const newStatus = ticket.status === "resolved" || ticket.status === "closed" ? "open" : ticket.status;

    await ticket.update({
      messages: msgs,
      status: newStatus,
    });

    return res.json({
      success: true,
      message: "Reply sent successfully",
      data: ticket,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not send reply" });
  }
}

/**
 * Shop Owner: List all tickets for their shop.
 * GET /api/tickets
 */
export async function listShopTickets(req: Request, res: Response) {
  try {
    const shopId = (req as any).auth?.shopId || (req as any).shopId || (req as any).user?.shop_id;
    const { status, category, priority } = req.query;
    const whereClause: any = {};
    if (shopId) whereClause.shop_id = Number(shopId);
    if (status && status !== "all") whereClause.status = status;
    if (category && category !== "all") whereClause.category = category;
    if (priority && priority !== "all") whereClause.priority = priority;

    const tickets = await CustomerSupportTicket.findAll({
      where: whereClause,
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: tickets,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load shop tickets" });
  }
}

/**
 * Shop Owner: Get ticket details.
 * GET /api/tickets/:id
 */
export async function getShopTicketDetail(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const shopId = (req as any).auth?.shopId || (req as any).shopId || (req as any).user?.shop_id;
    const whereClause: any = { id: Number(id) };
    if (shopId) whereClause.shop_id = Number(shopId);

    const ticket = await CustomerSupportTicket.findOne({
      where: whereClause,
      include: [
        { model: Shop, as: "shop", attributes: ["id", "name", "code", "phone", "email"] },
      ],
    });

    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found" });
    }

    return res.json({
      success: true,
      data: ticket,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load ticket" });
  }
}

/**
 * Shop Owner: Reply to a ticket or update its status.
 * POST /api/tickets/:id/reply
 */
export async function replyShopTicket(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { text, status } = req.body;
    const user = (req as any).user || (req as any).auth;

    const ticket = await CustomerSupportTicket.findByPk(Number(id));
    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found" });
    }

    const msgs = (ticket.messages as any[]) || [];
    if (text && String(text).trim()) {
      msgs.push({
        sender: "support",
        senderName: user?.name || user?.email || "Support Team",
        text: String(text).trim(),
        timestamp: new Date().toISOString(),
      });
    }

    const updates: any = { messages: msgs };
    if (status) {
      updates.status = status;
      if (status === "resolved" || status === "closed") {
        updates.resolved_at = new Date();
      }
    }

    await ticket.update(updates);

    return res.json({
      success: true,
      message: "Ticket updated successfully",
      data: ticket,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not update ticket" });
  }
}

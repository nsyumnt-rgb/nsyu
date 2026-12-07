import { Request, Response } from "express";
import { GiftCard, Customer, Shop } from "../models";
import { portalCustomer } from "../utils/portalCustomer";
import { Op } from "sequelize";

function generateCode(type: "gift_card" | "store_credit"): string {
  const prefix = type === "store_credit" ? "CRD" : "GIFT";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) part1 += chars[Math.floor(Math.random() * chars.length)];
  for (let i = 0; i < 4; i++) part2 += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${part1}-${part2}`;
}

/**
 * Public/Customer: Validate a gift card or store credit code and check its balance.
 * POST /api/marketplace/gift-cards/validate
 */
export async function validateGiftCard(req: Request, res: Response) {
  try {
    const { code, shopId } = req.body;
    if (!code || !String(code).trim()) {
      return res.status(400).json({ success: false, message: "Gift card code is required" });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const card = await GiftCard.findOne({
      where: { code: cleanCode },
    });

    if (!card) {
      return res.status(404).json({ success: false, message: "Invalid gift card or store credit code" });
    }

    if (card.status !== "active") {
      return res.status(400).json({ success: false, message: `This card is ${card.status}` });
    }

    if (card.expiry_date && new Date(card.expiry_date) < new Date()) {
      await card.update({ status: "expired" });
      return res.status(400).json({ success: false, message: "This gift card has expired" });
    }

    if (Number(card.current_balance) <= 0) {
      return res.status(400).json({ success: false, message: "This gift card has no remaining balance" });
    }

    if (card.shop_id && shopId && Number(card.shop_id) !== Number(shopId)) {
      return res.status(400).json({ success: false, message: "This voucher is only valid at its issuing shop" });
    }

    return res.json({
      success: true,
      message: "Gift card applied successfully!",
      data: {
        code: card.code,
        cardType: card.card_type,
        currentBalance: Number(card.current_balance),
        initialBalance: Number(card.initial_balance),
        expiryDate: card.expiry_date,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to validate gift card" });
  }
}

/**
 * Customer: List own gift cards & store credit vouchers.
 * GET /api/customer-portal/gift-cards
 */
export async function listCustomerGiftCards(req: Request, res: Response) {
  try {
    const customer = await portalCustomer(req);
    if (!customer?.id) {
      return res.status(401).json({ success: false, message: "Customer authentication required" });
    }

    const where: any = {
      [Op.or]: [
        { customer_id: customer.id },
        ...(customer.email ? [{ customer_email: customer.email }] : []),
        ...(customer.phone ? [{ customer_phone: customer.phone }] : []),
      ],
    };

    const cards = await GiftCard.findAll({
      where,
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: cards.map((c) => ({
        id: c.id,
        code: c.code,
        cardType: c.card_type,
        initialBalance: Number(c.initial_balance),
        currentBalance: Number(c.current_balance),
        status: c.status,
        expiryDate: c.expiry_date,
        notes: c.notes,
        createdAt: c.createdAt,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load gift cards" });
  }
}

/**
 * Shop Owner: Issue a new Gift Card or Store Credit voucher.
 * POST /api/gift-cards
 */
export async function issueGiftCard(req: Request, res: Response) {
  try {
    const shopId = (req as any).shopId || (req as any).user?.shop_id;
    const { cardType, amount, customerId, customerEmail, customerPhone, expiryDays, notes } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: "Valid voucher amount is required" });
    }

    const type = cardType === "store_credit" ? "store_credit" : "gift_card";
    const code = generateCode(type);

    let expiry: Date | null = null;
    if (expiryDays && Number(expiryDays) > 0) {
      expiry = new Date();
      expiry.setDate(expiry.getDate() + Number(expiryDays));
    }

    const card = await GiftCard.create({
      code,
      card_type: type,
      shop_id: shopId ? Number(shopId) : null,
      customer_id: customerId ? Number(customerId) : null,
      customer_email: customerEmail ? String(customerEmail).trim().toLowerCase() : null,
      customer_phone: customerPhone ? String(customerPhone).trim() : null,
      initial_balance: Number(amount),
      current_balance: Number(amount),
      status: "active",
      expiry_date: expiry,
      notes: notes ? String(notes).trim() : null,
    });

    return res.status(201).json({
      success: true,
      message: `${type === "store_credit" ? "Store Credit" : "Gift Card"} ${code} issued successfully!`,
      data: card,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not issue gift card" });
  }
}

/**
 * Shop Owner: List gift cards issued by shop.
 * GET /api/gift-cards
 */
export async function listShopGiftCards(req: Request, res: Response) {
  try {
    const shopId = (req as any).shopId || (req as any).user?.shop_id;
    const where: any = {};
    if (shopId) where.shop_id = Number(shopId);

    const cards = await GiftCard.findAll({
      where,
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: cards,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load gift cards" });
  }
}

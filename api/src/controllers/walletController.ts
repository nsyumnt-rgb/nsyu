import { Request, Response } from "express";
import crypto from "crypto";
import { Op } from "sequelize";
import { CustomerWallet, CustomerWalletTransaction, Customer, Order } from "../models";

function generateReferralCode(customerId: number): string {
  const hash = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `NSYU${customerId}${hash}`;
}

/**
 * GET /api/customer-portal/wallet
 * Returns current customer wallet, points, referral code, and transaction ledger.
 */
export async function getCustomerWallet(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;

    let wallet = await CustomerWallet.findOne({ where: { customer_id: customerId } });

    if (!wallet) {
      const code = generateReferralCode(customerId);
      wallet = await CustomerWallet.create({
        customer_id: customerId,
        cashback_balance: 0,
        loyalty_points: 50, // Welcome gift 50 points!
        referral_code: code,
        status: "active",
      });

      // Record welcome bonus transaction
      await CustomerWalletTransaction.create({
        wallet_id: wallet.id,
        customer_id: customerId,
        type: "welcome_bonus",
        amount: 0,
        points: 50,
        balance_after: 0,
        points_after: 50,
        reference_type: "bonus",
        description: "Welcome gift: 50 Loyalty Reward Points!",
      });
    }

    const transactions = await CustomerWalletTransaction.findAll({
      where: { wallet_id: wallet.id },
      order: [["created_at", "DESC"]],
      limit: 20,
    });

    return res.json({
      success: true,
      data: {
        id: wallet.id,
        cashbackBalance: Number(wallet.cashback_balance || 0),
        loyaltyPoints: Number(wallet.loyalty_points || 0),
        referralCode: wallet.referral_code,
        status: wallet.status,
        transactions: transactions.map((t) => ({
          id: t.id,
          type: t.type,
          amount: Number(t.amount || 0),
          points: Number(t.points || 0),
          balanceAfter: Number(t.balance_after || 0),
          pointsAfter: Number(t.points_after || 0),
          description: t.description,
          createdAt: t.created_at ?? (t as any).createdAt,
        })),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load wallet" });
  }
}

/**
 * POST /api/customer-portal/wallet/redeem-points
 * Calculates redemption discount (1 point = ₹1).
 */
export async function redeemLoyaltyPoints(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const { points, cartTotal } = req.body;

    const reqPoints = parseInt(points, 10);
    const total = parseFloat(cartTotal) || 0;

    if (isNaN(reqPoints) || reqPoints <= 0) {
      return res.status(400).json({ success: false, message: "Valid points number required" });
    }

    const wallet = await CustomerWallet.findOne({ where: { customer_id: customerId } });
    if (!wallet || Number(wallet.loyalty_points) < reqPoints) {
      return res.status(400).json({ success: false, message: "Insufficient loyalty points" });
    }

    // 1 point = ₹1, maximum 25% of cart total
    const maxRedeemablePoints = Math.min(Number(wallet.loyalty_points), Math.floor(total * 0.25));
    if (reqPoints > maxRedeemablePoints) {
      return res.status(400).json({
        success: false,
        message: `Maximum redeemable points for this order is ${maxRedeemablePoints} (up to 25% of order value)`,
      });
    }

    const discountAmount = reqPoints; // 1 point = ₹1

    return res.json({
      success: true,
      data: {
        redeemedPoints: reqPoints,
        discountAmount,
        remainingPoints: Number(wallet.loyalty_points) - reqPoints,
      },
      message: `Successfully applied ₹${discountAmount} discount using ${reqPoints} points!`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to redeem points" });
  }
}

/**
 * POST /api/customer-portal/wallet/apply-referral
 * Applies a friend's referral code to receive ₹50 cashback bonus.
 */
export async function applyReferralCode(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const { code } = req.body;

    if (!code || !String(code).trim()) {
      return res.status(400).json({ success: false, message: "Referral code is required" });
    }

    const cleanCode = String(code).trim().toUpperCase();

    const wallet = await CustomerWallet.findOne({ where: { customer_id: customerId } });
    if (!wallet) {
      return res.status(404).json({ success: false, message: "Customer wallet not found" });
    }

    if (wallet.referral_code === cleanCode) {
      return res.status(400).json({ success: false, message: "You cannot use your own referral code" });
    }

    if (wallet.referred_by_id) {
      return res.status(400).json({ success: false, message: "You have already applied a referral code" });
    }

    const referrerWallet = await CustomerWallet.findOne({ where: { referral_code: cleanCode } });
    if (!referrerWallet) {
      return res.status(404).json({ success: false, message: "Invalid referral code" });
    }

    // Credit ₹50 to referee
    const newBalance = Number(wallet.cashback_balance || 0) + 50;
    wallet.cashback_balance = newBalance;
    wallet.referred_by_id = referrerWallet.customer_id;
    await wallet.save();

    await CustomerWalletTransaction.create({
      wallet_id: wallet.id,
      customer_id: customerId,
      type: "referral_bonus",
      amount: 50,
      points: 0,
      balance_after: newBalance,
      points_after: wallet.loyalty_points,
      reference_type: "referral",
      reference_id: referrerWallet.id,
      description: `Referral bonus: ₹50 credited using code ${cleanCode}!`,
    });

    // Credit ₹100 to referrer
    const refNewBalance = Number(referrerWallet.cashback_balance || 0) + 100;
    referrerWallet.cashback_balance = refNewBalance;
    await referrerWallet.save();

    await CustomerWalletTransaction.create({
      wallet_id: referrerWallet.id,
      customer_id: referrerWallet.customer_id,
      type: "referral_bonus",
      amount: 100,
      points: 0,
      balance_after: refNewBalance,
      points_after: referrerWallet.loyalty_points,
      reference_type: "referral",
      reference_id: wallet.id,
      description: "Referral reward: A friend joined using your code! +₹100 credited",
    });

    return res.json({
      success: true,
      message: "Referral code applied! ₹50 bonus has been added to your cashback wallet.",
      data: { newBalance },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to apply referral code" });
  }
}

/**
 * GET /api/customer-portal/membership
 * Returns VIP membership tier, lifetime spend, points multiplier, and tier perks (Feature 106).
 */
export async function getCustomerMembership(req: Request, res: Response) {
  try {
    const customerId = req.customer!.customerId;
    const wallet = await CustomerWallet.findOne({ where: { customer_id: customerId } });

    // Calculate lifetime completed orders spend
    const orders = await Order.findAll({
      where: {
        customer_id: customerId,
        status: { [Op.in]: ["delivered", "completed", "billed", "BILLED"] },
      },
      attributes: ["total_amount"],
    });

    const lifetimeSpend = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
    const loyaltyPoints = Number(wallet?.loyalty_points || 0);

    // Determine Tier:
    // Platinum: Spend >= 15000 OR Points >= 4000
    // Gold: Spend >= 5000 OR Points >= 1500
    // Silver: Spend >= 2000 OR Points >= 500
    // Bronze: default
    let tier: "bronze" | "silver" | "gold" | "platinum" = "bronze";
    let tierMultiplier = 1.0;
    let nextTier: "silver" | "gold" | "platinum" | null = "silver";
    let targetSpend = 2000;
    let targetPoints = 500;
    let perks: string[] = [
      "1x Reward Points on all purchases",
      "₹50 Welcome Cashback on signup",
      "Standard Store & Delivery support",
    ];

    if (lifetimeSpend >= 15000 || loyaltyPoints >= 4000) {
      tier = "platinum";
      tierMultiplier = 2.0;
      nextTier = null;
      targetSpend = 15000;
      targetPoints = 4000;
      perks = [
        "2x Double Reward Points on every order",
        "Unlimited Free Home Delivery (No minimum order)",
        "Priority VIP Order Dispatch & Fulfillment",
        "Dedicated VIP Customer Concierge",
        "Special Birthday & Anniversary Surprise Gifts",
      ];
    } else if (lifetimeSpend >= 5000 || loyaltyPoints >= 1500) {
      tier = "gold";
      tierMultiplier = 1.5;
      nextTier = "platinum";
      targetSpend = 15000;
      targetPoints = 4000;
      perks = [
        "1.5x Reward Points on all purchases",
        "Free Delivery on orders above ₹299",
        "Early 24-hour Access to Festival Flash Sales",
        "Priority Helpdesk Support Ticket Handling",
      ];
    } else if (lifetimeSpend >= 2000 || loyaltyPoints >= 500) {
      tier = "silver";
      tierMultiplier = 1.25;
      nextTier = "gold";
      targetSpend = 5000;
      targetPoints = 1500;
      perks = [
        "1.25x Reward Points on all purchases",
        "Flat ₹20 Delivery Discount on all orders",
        "Exclusive Member-only Monthly Promo Coupons",
      ];
    }

    const currentBase = tier === "bronze" ? 0 : tier === "silver" ? 2000 : 5000;
    const progressPercent = nextTier
      ? Math.min(100, Math.max(10, Math.round(((lifetimeSpend - currentBase) / (targetSpend - currentBase)) * 100)))
      : 100;

    return res.json({
      success: true,
      data: {
        tier,
        tierTitle: `${tier.toUpperCase()} VIP MEMBER`,
        tierMultiplier,
        lifetimeSpend,
        currentPoints: loyaltyPoints,
        nextTier,
        targetSpend,
        targetPoints,
        spendNeeded: nextTier ? Math.max(0, targetSpend - lifetimeSpend) : 0,
        progressPercent,
        perks,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load VIP membership" });
  }
}

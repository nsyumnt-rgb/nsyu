import { Request, Response } from "express";
import { Op } from "sequelize";
import { Coupon } from "../models";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function getAvailableCoupons(req: Request, res: Response) {
  try {
    const shopId = req.query.shopId ? Number(req.query.shopId) : null;
    const now = new Date();

    const where: any = {
      status: "active",
      valid_from: { [Op.lte]: now },
      valid_until: { [Op.gte]: now },
    };

    if (shopId) {
      where[Op.or] = [{ shop_id: null }, { shop_id: shopId }];
    } else {
      where.shop_id = null;
    }

    const coupons = await Coupon.findAll({
      where,
      order: [["min_order_value", "ASC"]],
      limit: 10,
    });

    return res.json({
      success: true,
      data: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        description: c.description,
        discountType: c.discount_type,
        discountValue: Number(c.discount_value),
        minOrderValue: Number(c.min_order_value),
        maxDiscount: c.max_discount ? Number(c.max_discount) : null,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load coupons" });
  }
}

export async function applyCoupon(req: Request, res: Response) {
  try {
    const { code, shopId, subtotal } = req.body || {};
    if (!code) return res.status(400).json({ success: false, message: "Coupon code is required" });

    const orderSubtotal = Number(subtotal || 0);
    const cleanCode = String(code).trim().toUpperCase();
    const now = new Date();

    const coupon = await Coupon.findOne({
      where: {
        code: cleanCode,
        status: "active",
      },
    });

    if (!coupon) {
      return res.status(404).json({ success: false, message: "Invalid coupon code" });
    }

    if (new Date(coupon.valid_from) > now || new Date(coupon.valid_until) < now) {
      return res.status(400).json({ success: false, message: "This coupon code has expired" });
    }

    if (coupon.shop_id && shopId && Number(coupon.shop_id) !== Number(shopId)) {
      return res.status(400).json({ success: false, message: "This coupon is not valid for this shop" });
    }

    if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
      return res.status(400).json({ success: false, message: "This coupon has reached its maximum usage limit" });
    }

    if (orderSubtotal < Number(coupon.min_order_value)) {
      return res.status(400).json({
        success: false,
        message: `Minimum order value of ₹${coupon.min_order_value} required for this coupon`,
      });
    }

    let discountAmount = 0;
    if (coupon.discount_type === "percentage") {
      discountAmount = round2((orderSubtotal * Number(coupon.discount_value)) / 100);
      if (coupon.max_discount && discountAmount > Number(coupon.max_discount)) {
        discountAmount = Number(coupon.max_discount);
      }
    } else {
      discountAmount = round2(Number(coupon.discount_value));
    }

    discountAmount = Math.min(discountAmount, orderSubtotal);
    const finalTotal = round2(Math.max(0, orderSubtotal - discountAmount));

    return res.json({
      success: true,
      message: `Coupon "${cleanCode}" applied! You saved ₹${discountAmount.toFixed(2)}`,
      data: {
        code: cleanCode,
        discountType: coupon.discount_type,
        discountValue: Number(coupon.discount_value),
        discountAmount,
        finalTotal,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to apply coupon" });
  }
}

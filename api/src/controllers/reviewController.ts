import { Request, Response } from "express";
import { ProductReview, ProductAlert, Product, Shop, Order, OrderItem } from "../models";
import { portalCustomer } from "../utils/portalCustomer";

export async function getProductReviews(req: Request, res: Response) {
  try {
    const shopId = Number(req.params.shopId);
    const productId = Number(req.params.productId);

    if (!productId) {
      return res.status(400).json({ success: false, message: "productId is required" });
    }

    const reviews = await ProductReview.findAll({
      where: {
        product_id: productId,
        status: "approved",
      },
      order: [["created_at", "DESC"]],
      limit: 50,
    });

    const totalReviews = reviews.length;
    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;

    for (const r of reviews) {
      const star = Math.min(5, Math.max(1, Math.round(r.rating)));
      distribution[star] = (distribution[star] || 0) + 1;
      sum += r.rating;
    }

    const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : 0;

    return res.json({
      success: true,
      data: {
        averageRating,
        totalReviews,
        distribution,
        reviews: reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          title: r.review_title,
          comment: r.comment,
          customerName: r.customer_name,
          isVerifiedPurchase: r.is_verified_purchase,
          createdAt: r.createdAt,
        })),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not fetch reviews" });
  }
}

export async function submitProductReview(req: Request, res: Response) {
  try {
    const { shopId, productId, rating, title, comment, customerName } = req.body;

    if (!productId || !shopId) {
      return res.status(400).json({ success: false, message: "productId and shopId are required" });
    }

    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      return res.status(400).json({ success: false, message: "Rating must be between 1 and 5" });
    }

    const customer = await portalCustomer(req);
    let customerId = customer ? customer.id : null;
    let displayName = (customerName || (customer && customer.name) || "Verified Shopper").trim();

    // Check if customer is a verified buyer
    let isVerified = false;
    if (customerId) {
      const orderMatch = await Order.findOne({
        where: { customer_id: customerId, shop_id: shopId },
        include: [
          {
            model: OrderItem,
            as: "items",
            where: { product_id: productId },
          },
        ],
      });
      if (orderMatch) isVerified = true;
    }

    const review = await ProductReview.create({
      product_id: Number(productId),
      shop_id: Number(shopId),
      customer_id: customerId,
      customer_name: displayName,
      rating: numRating,
      review_title: title ? String(title).slice(0, 200) : null,
      comment: comment ? String(comment).slice(0, 2000) : null,
      is_verified_purchase: isVerified,
      status: "approved",
    });

    return res.status(201).json({
      success: true,
      message: "Review submitted successfully",
      data: {
        id: review.id,
        rating: review.rating,
        title: review.review_title,
        comment: review.comment,
        customerName: review.customer_name,
        isVerifiedPurchase: review.is_verified_purchase,
        createdAt: review.createdAt,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not submit review" });
  }
}

export async function subscribeProductAlert(req: Request, res: Response) {
  try {
    const { shopId, productId, email, phone, alertType, targetPrice } = req.body;

    if (!productId || !shopId) {
      return res.status(400).json({ success: false, message: "productId and shopId are required" });
    }
    if (!email && !phone) {
      return res.status(400).json({ success: false, message: "Please provide either an email or phone number" });
    }

    const type = alertType === "price_drop" ? "price_drop" : "back_in_stock";
    const customer = await portalCustomer(req);

    const alert = await ProductAlert.create({
      product_id: Number(productId),
      shop_id: Number(shopId),
      customer_id: customer?.id || null,
      email: email ? String(email).trim().toLowerCase() : null,
      phone: phone ? String(phone).trim() : null,
      alert_type: type,
      target_price: targetPrice ? Number(targetPrice) : null,
      status: "active",
    });

    return res.status(201).json({
      success: true,
      message:
        type === "back_in_stock"
          ? "You will be notified immediately when this product is back in stock!"
          : "You will be notified when the price drops!",
      data: { id: alert.id },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not create alert" });
  }
}

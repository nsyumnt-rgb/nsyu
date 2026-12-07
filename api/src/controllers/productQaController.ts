import { Request, Response } from "express";
import { ProductQuestion, Product, Shop } from "../models";
import { portalCustomer } from "../utils/portalCustomer";

/**
 * Public: Get approved questions and answers for a product.
 * GET /api/marketplace/products/:productId/questions
 */
export async function getProductQuestions(req: Request, res: Response) {
  try {
    const { productId } = req.params;
    if (!productId) {
      return res.status(400).json({ success: false, message: "productId is required" });
    }

    const questions = await ProductQuestion.findAll({
      where: {
        product_id: Number(productId),
        status: "approved",
      },
      order: [
        ["upvotes", "DESC"],
        ["createdAt", "DESC"],
      ],
    });

    return res.json({
      success: true,
      data: questions.map((q) => ({
        id: q.id,
        productId: q.product_id,
        customerName: q.customer_name,
        question: q.question,
        answer: q.answer,
        answeredBy: q.answered_by,
        answeredAt: q.answered_at,
        upvotes: q.upvotes,
        createdAt: q.createdAt,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load questions" });
  }
}

/**
 * Customer / Public: Ask a question about a product.
 * POST /api/marketplace/products/:productId/questions
 */
export async function askProductQuestion(req: Request, res: Response) {
  try {
    const { productId } = req.params;
    const { question, customerName, shopId } = req.body;
    const customer = await portalCustomer(req);

    if (!productId) {
      return res.status(400).json({ success: false, message: "productId is required" });
    }
    if (!question || !String(question).trim()) {
      return res.status(400).json({ success: false, message: "Question text is required" });
    }

    const product = await Product.findByPk(Number(productId));
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    let targetShopId = shopId ? Number(shopId) : null;
    if (!targetShopId) {
      const shopMatch = await Shop.findOne({ where: { owner_id: product.owner_id } });
      targetShopId = shopMatch ? shopMatch.id : 1;
    }

    const name = (customerName || customer?.name || "Shopper").trim();

    const created = await ProductQuestion.create({
      product_id: product.id,
      shop_id: targetShopId,
      customer_id: customer?.id || null,
      customer_name: name,
      question: String(question).trim(),
      status: "approved",
      upvotes: 0,
    });

    return res.status(201).json({
      success: true,
      message: "Question submitted successfully!",
      data: {
        id: created.id,
        productId: created.product_id,
        customerName: created.customer_name,
        question: created.question,
        answer: null,
        answeredBy: null,
        answeredAt: null,
        upvotes: created.upvotes,
        createdAt: created.createdAt,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not submit question" });
  }
}

/**
 * Shop Owner / Staff: Answer a product question.
 * POST /api/products/questions/:id/answer
 */
export async function answerProductQuestion(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { answer, answeredBy } = req.body;
    const shopId = (req as any).shopId || (req as any).user?.shop_id;

    if (!answer || !String(answer).trim()) {
      return res.status(400).json({ success: false, message: "Answer text is required" });
    }

    const question = await ProductQuestion.findByPk(Number(id));
    if (!question) {
      return res.status(404).json({ success: false, message: "Question not found" });
    }

    if (shopId && question.shop_id !== Number(shopId)) {
      return res.status(403).json({ success: false, message: "Not authorized to answer for this shop" });
    }

    const responder = (answeredBy || (req as any).user?.name || "Verified Seller").trim();

    await question.update({
      answer: String(answer).trim(),
      answered_by: responder,
      answered_at: new Date(),
    });

    return res.json({
      success: true,
      message: "Answer published successfully!",
      data: question,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not answer question" });
  }
}

/**
 * Public: Upvote a question for helpfulness.
 * POST /api/marketplace/questions/:id/upvote
 */
export async function upvoteProductQuestion(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const question = await ProductQuestion.findByPk(Number(id));
    if (!question) {
      return res.status(404).json({ success: false, message: "Question not found" });
    }

    await question.increment("upvotes", { by: 1 });
    await question.reload();

    return res.json({
      success: true,
      data: { id: question.id, upvotes: question.upvotes },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not upvote question" });
  }
}

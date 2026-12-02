import { Request, Response } from "express";
import { marketplaceVisibleSql } from "../utils/productVisibility";
import { QueryTypes } from "sequelize";
import { sequelize, Shop, ShopPortalSettings, ProductImage, ProductVariant } from "../models";
import { PRODUCT_IMAGE_ORDER, PRODUCT_IMAGE_ORDER_SQL } from "../utils/productImageOrder";

/** SQL true when the shop sells without stock (settings.allowNegativeStock), in this database's JSON syntax. */
function negStockAllowed(alias = "s"): string {
  if (sequelize.getDialect() === "postgres") return `COALESCE(${alias}.settings::jsonb ->> 'allowNegativeStock', '') = 'true'`;
  if (sequelize.getDialect() === "sqlite") return `json_extract(${alias}.settings, '$.allowNegativeStock') IN (1, 'true')`;
  return `JSON_UNQUOTE(JSON_EXTRACT(${alias}.settings, '$.allowNegativeStock')) = 'true'`;
}

/**
 * PUBLIC MARKETPLACE (MultiShop Phase 1) — read-only, no login.
 *
 * A "listing" is one product sold by one shop: products belong to an owner,
 * stock is held per shop, so every active shop of the owner lists the
 * owner's active products with that shop's own stock.
 *
 * Never exposes purchase_price, profit, supplier or any customer data.
 * Only shops with status "active" are visible.
 */

const MAX_LIMIT = 48;

function pageParams(req: Request, def = 24) {
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || def));
  const page = Math.max(1, Number(req.query.page) || 1);
  return { limit, page, offset: (page - 1) * limit };
}

/** Lower-cased, whitespace-collapsed key used to match "the same product" across shops. */
export function productMatchKey(name: string, brand?: string | null) {
  const norm = (v?: string | null) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(brand)}|${norm(name)}`;
}

const LISTING_SELECT = `
  p.id AS product_id, p.name, p.brand, p.barcode, p.sku, p.description, p.video_url,
  COALESCE(NULLIF(p.live_price, 0), p.selling_price) AS price,
  p.selling_price, p.live_price, p.mrp, p.tax_percent, p.created_at,
  c.name AS category_name,
  s.id AS shop_id, s.name AS shop_name, s.code AS shop_code, s.address AS shop_address,
  s.settings AS shop_settings,
  COALESCE(ps.current_stock, 0) AS stock,
  (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY ${PRODUCT_IMAGE_ORDER_SQL} LIMIT 1) AS image_url
`;
const LISTING_FROM = `
  FROM products p
  JOIN shops s ON s.owner_id = p.owner_id AND s.status = 'active'
  LEFT JOIN product_stocks ps ON ps.product_id = p.id AND ps.shop_id = s.id
  LEFT JOIN categories c ON c.id = p.category_id
`;

function toListing(r: any) {
  const price = Number(r.price) || 0;
  const mrp = Number(r.mrp) || 0;
  const sellingPrice = Number(r.selling_price) || price;
  const livePrice = r.live_price !== null && r.live_price !== undefined ? Number(r.live_price) : null;
  let allowNegative = false;
  try {
    const s = typeof r.shop_settings === "string" ? JSON.parse(r.shop_settings) : r.shop_settings;
    allowNegative = Boolean(s?.allowNegativeStock);
  } catch {}
  const rawStock = Number(r.stock) || 0;
  const inStock = allowNegative || rawStock > 0;
  return {
    productId: Number(r.product_id),
    name: r.name,
    brand: r.brand || null,
    sku: r.sku,
    category: r.category_name || null,
    price,
    sellingPrice,
    livePrice,
    isLivePrice: livePrice !== null && livePrice > 0,
    mrp,
    discountPercent: mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0,
    gstPercent: Number(r.tax_percent) || 0,
    stock: rawStock > 0 ? rawStock : (allowNegative ? 99 : 0),
    inStock,
    imageUrl: r.image_url || null,
    shop: { id: Number(r.shop_id), name: r.shop_name, code: r.shop_code, address: r.shop_address || null },
  };
}

/**
 * GET /api/marketplace/products
 *   ?q= &category= (name) &shopId= &ids=1,2 &minPrice= &maxPrice= &inStock=true
 *   &sort=relevance|newest|price_asc|price_desc &page= &limit=
 */
export async function searchListings(req: Request, res: Response) {
  try {
    const { limit, page, offset } = pageParams(req);
    const where: string[] = [`p.status = 'active'${marketplaceVisibleSql("p")}`];
    const rep: Record<string, any> = { limit, offset };

    const q = String(req.query.q || "").trim().toLowerCase();
    if (q) {
      where.push("(LOWER(p.name) LIKE :q OR LOWER(COALESCE(p.brand, '')) LIKE :q OR LOWER(p.sku) LIKE :q OR LOWER(COALESCE(c.name, '')) LIKE :q)");
      rep.q = `%${q}%`;
    }
    const category = String(req.query.category || "").trim().toLowerCase();
    if (category) {
      where.push("LOWER(c.name) = :category");
      rep.category = category;
    }
    if (req.query.shopId) {
      where.push("s.id = :shopId");
      rep.shopId = Number(req.query.shopId);
    }
    // ?ids=1,2,3 — the products a shopper saved to their wishlist (max 100)
    if (req.query.ids !== undefined) {
      const ids = [...new Set(String(req.query.ids).split(",").map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
      where.push(ids.length ? "p.id IN (:ids)" : "1 = 0");
      if (ids.length) rep.ids = ids;
      rep.limit = 200; // a wishlist comes back in one page: each saved product, from every shop selling it
      rep.offset = 0;
    }
    const min = Number(req.query.minPrice);
    if (req.query.minPrice !== undefined && req.query.minPrice !== "" && Number.isFinite(min)) {
      where.push("p.selling_price >= :minPrice");
      rep.minPrice = min;
    }
    const max = Number(req.query.maxPrice);
    if (req.query.maxPrice !== undefined && req.query.maxPrice !== "" && Number.isFinite(max)) {
      where.push("p.selling_price <= :maxPrice");
      rep.maxPrice = max;
    }
    if (String(req.query.inStock) === "true") where.push(`(COALESCE(ps.current_stock, 0) > 0 OR ${negStockAllowed()})`);

    const sort = String(req.query.sort || "relevance");
    const order =
      sort === "price_asc"
        ? "p.selling_price ASC, p.id ASC"
        : sort === "price_desc"
        ? "p.selling_price DESC, p.id DESC"
        : sort === "newest"
        ? "p.created_at DESC, p.id DESC"
        : // relevance: name matches first, then in-stock, then name
          (q ? "CASE WHEN LOWER(p.name) LIKE :qStart THEN 0 ELSE 1 END, " : "") + `CASE WHEN (COALESCE(ps.current_stock, 0) > 0 OR ${negStockAllowed()}) THEN 0 ELSE 1 END, p.name ASC`;
    if (q && sort === "relevance") rep.qStart = `${q}%`;

    const whereSql = `WHERE ${where.join(" AND ")}`;
    const [rows, countRows] = await Promise.all([
      sequelize.query(`SELECT ${LISTING_SELECT} ${LISTING_FROM} ${whereSql} ORDER BY ${order} LIMIT :limit OFFSET :offset`, {
        replacements: rep,
        type: QueryTypes.SELECT,
      }),
      sequelize.query(`SELECT COUNT(*) AS total ${LISTING_FROM} ${whereSql}`, { replacements: rep, type: QueryTypes.SELECT }),
    ]);
    const total = Number((countRows[0] as any)?.total || 0);

    return res.json({
      success: true,
      data: (rows as any[]).map(toListing),
      pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Search failed" });
  }
}

/** GET /api/marketplace/categories — category names merged across shops, with product counts. */
export async function listMarketCategories(_req: Request, res: Response) {
  try {
    const rows = await sequelize.query(
      `SELECT c.name AS name, COUNT(*) AS count,
              COALESCE(c.image_url, MIN((SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY ${PRODUCT_IMAGE_ORDER_SQL} LIMIT 1))) AS image_url,
              c.icon AS icon
       ${LISTING_FROM}
       WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND c.name IS NOT NULL
       GROUP BY c.name, c.image_url, c.icon
       ORDER BY COUNT(*) DESC, c.name ASC`,
      { type: QueryTypes.SELECT }
    );
    return res.json({
      success: true,
      data: (rows as any[]).map((r) => ({
        name: r.name,
        count: Number(r.count),
        imageUrl: r.image_url || null,
        icon: r.icon || null,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load categories" });
  }
}

/** GET /api/marketplace/shops?q=&page=&limit= — active shops with their public profile. */
export async function listMarketShops(req: Request, res: Response) {
  try {
    const { limit, page, offset } = pageParams(req, 12);
    const q = String(req.query.q || "").trim().toLowerCase();
    const rep: Record<string, any> = { limit, offset };
    let where = "WHERE s.status = 'active'";
    if (q) {
      where += " AND (LOWER(s.name) LIKE :q OR LOWER(COALESCE(s.address, '')) LIKE :q)";
      rep.q = `%${q}%`;
    }
    // ?codes=A,B — the shops a shopper saved to their wishlist (max 100)
    if (req.query.codes !== undefined) {
      const codes = [...new Set(String(req.query.codes).split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 100);
      where += codes.length ? " AND s.code IN (:codes)" : " AND 1 = 0";
      if (codes.length) rep.codes = codes;
    }
    const rows = await sequelize.query(
      `SELECT s.id, s.name, s.code, s.address, s.phone, s.logo,
              (SELECT COUNT(*) FROM products p WHERE p.owner_id = s.owner_id AND p.status = 'active'${marketplaceVisibleSql("p")}) AS product_count,
              (SELECT COUNT(*) FROM products p JOIN product_stocks ps ON ps.product_id = p.id AND ps.shop_id = s.id
                 WHERE p.owner_id = s.owner_id AND p.status = 'active'${marketplaceVisibleSql("p")}
                 AND (ps.current_stock > 0 OR ${negStockAllowed()})) AS in_stock_count
       FROM shops s ${where}
       ORDER BY in_stock_count DESC, s.name ASC
       LIMIT :limit OFFSET :offset`,
      { replacements: rep, type: QueryTypes.SELECT }
    );
    const countRows = await sequelize.query(`SELECT COUNT(*) AS total FROM shops s ${where}`, { replacements: rep, type: QueryTypes.SELECT });
    const total = Number((countRows[0] as any)?.total || 0);
    return res.json({
      success: true,
      data: (rows as any[]).map((r) => ({
        id: Number(r.id),
        name: r.name,
        code: r.code,
        address: r.address || null,
        phone: r.phone || null,
        logo: r.logo || null,
        productCount: Number(r.product_count) || 0,
        inStockCount: Number(r.in_stock_count) || 0,
      })),
      pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load shops" });
  }
}

/** GET /api/marketplace/shops/:code — one shop's public storefront header. */
export async function getMarketShop(req: Request, res: Response) {
  try {
    const code = String(req.params.code || "").trim();
    const shop = await Shop.findOne({ where: { code, status: "active" } });
    if (!shop) return res.status(404).json({ success: false, message: "Shop not found" });
    const settings = await ShopPortalSettings.findOne({ where: { shop_id: shop.id } });
    const cats = await sequelize.query(
      `SELECT c.name AS name, COUNT(*) AS count ${LISTING_FROM}
       WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND s.id = :shopId AND c.name IS NOT NULL
       GROUP BY c.name ORDER BY c.name ASC`,
      { replacements: { shopId: shop.id }, type: QueryTypes.SELECT }
    );
    return res.json({
      success: true,
      data: {
        id: shop.id,
        name: shop.name,
        code: shop.code,
        address: shop.address || null,
        phone: shop.phone || null,
        email: shop.email || null,
        logo: shop.logo || null,
        banner: (shop.settings as any)?.bannerUrl || null,
        // Working days, timings, lunch break, holidays (Settings → Shop → Business Hours).
        hours: (shop.settings as any)?.businessHours || null,
        acceptsOrders: settings ? Boolean(settings.allow_orders) : true,
        minOrderValue: Number(settings?.min_order_value || 0),
        policies: {
          privacyPolicy: settings?.privacy_policy || null,
          termsConditions: settings?.terms_conditions || null,
          returnPolicy: settings?.return_policy || null,
          announcement: settings?.announcement_active ? settings.announcement_banner || null : null,
        },
        categories: (cats as any[]).map((c) => ({ name: c.name, count: Number(c.count) })),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load shop" });
  }
}

/**
 * GET /api/marketplace/shops/:shopId/products/:productId
 * Product detail for one shop + the same product in other shops (price comparison).
 * "Same product" = equal barcode, otherwise equal brand + name (case/space-insensitive).
 */
export async function getListing(req: Request, res: Response) {
  try {
    const shopId = Number(req.params.shopId);
    const productId = Number(req.params.productId);
    const rows = (await sequelize.query(`SELECT ${LISTING_SELECT} ${LISTING_FROM} WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND s.id = :shopId AND p.id = :productId`, {
      replacements: { shopId, productId },
      type: QueryTypes.SELECT,
    })) as any[];
    if (!rows.length) return res.status(404).json({ success: false, message: "Product not found" });
    const base = rows[0];

    const images = await ProductImage.findAll({
      where: { product_id: productId },
      attributes: ["id", "url", "is_primary", "sort_order"],
      order: PRODUCT_IMAGE_ORDER,
    });

    const variants = await ProductVariant.findAll({
      where: { product_id: productId, status: "active" },
      order: [["id", "ASC"]],
    });

    // Candidates are narrowed in SQL (barcode, or same brand + same first word); the exact
    // "same product" test runs below with whitespace-insensitive keys, which SQL can't do portably.
    const barcode = String(base.barcode || "").trim();
    const key = productMatchKey(base.name, base.brand);
    const firstWord = String(base.name || "").toLowerCase().trim().split(/\s+/)[0] || "";
    const candidates = (await sequelize.query(
      `SELECT ${LISTING_SELECT} ${LISTING_FROM}
       WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND NOT (s.id = :shopId AND p.id = :productId)
         AND (
           (:barcode <> '' AND p.barcode = :barcode)
           OR (LOWER(TRIM(COALESCE(p.brand, ''))) = :brand AND LOWER(TRIM(p.name)) LIKE :firstWord)
         )
       ORDER BY p.selling_price ASC
       LIMIT 200`,
      {
        replacements: { shopId, productId, barcode, brand: String(base.brand || "").toLowerCase().trim(), firstWord: `${firstWord}%` },
        type: QueryTypes.SELECT,
      }
    )) as any[];
    const others = candidates
      .filter((r) => (barcode && String(r.barcode || "").trim() === barcode) || productMatchKey(r.name, r.brand) === key)
      .slice(0, 20);

    return res.json({
      success: true,
      data: {
        ...toListing(base),
        description: base.description || null,
        videoUrl: base.video_url || null,
        images: images.map((i) => ({ id: i.id, url: i.url, isPrimary: i.is_primary })),
        variants: variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          barcode: v.barcode,
          title: v.title,
          option1Name: v.option1_name,
          option1Value: v.option1_value,
          option2Name: v.option2_name,
          option2Value: v.option2_value,
          option3Name: v.option3_name,
          option3Value: v.option3_value,
          sellingPrice: Number(v.selling_price),
          mrp: Number(v.mrp),
          currentStock: Number(v.current_stock),
          imageUrl: v.image_url,
        })),
        otherOffers: others.map(toListing),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load product" });
  }
}

/**
 * GET /api/marketplace/shops/:shopId/products/:productId/frequently-bought-together
 * Identifies complementary or co-purchased items to recommend as a bundle (Feature 34).
 */
export async function getFrequentlyBoughtTogether(req: Request, res: Response) {
  try {
    const shopId = Number(req.params.shopId);
    const productId = Number(req.params.productId);

    // 1. Fetch current product
    const currentRows = (await sequelize.query(
      `SELECT ${LISTING_SELECT} ${LISTING_FROM}
       WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND s.id = :shopId AND p.id = :productId`,
      { replacements: { shopId, productId }, type: QueryTypes.SELECT }
    )) as any[];

    if (!currentRows.length) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    const currentListing = toListing(currentRows[0]);

    // 2. Look for items frequently bought together in SaleItems / OrderItems
    let candidateIds: number[] = [];
    try {
      const coPurchased = (await sequelize.query(
        `SELECT si2.product_id, COUNT(*) as cnt
         FROM sale_items si1
         JOIN sale_items si2 ON si1.sale_id = si2.sale_id
         WHERE si1.product_id = :productId AND si2.product_id <> :productId
         GROUP BY si2.product_id
         ORDER BY cnt DESC
         LIMIT 2`,
        { replacements: { productId }, type: QueryTypes.SELECT }
      )) as any[];
      candidateIds = coPurchased.map((c) => Number(c.product_id)).filter(Boolean);
    } catch {}

    // 3. If fewer than 2, complement with top items from same category or same shop
    if (candidateIds.length < 2) {
      const needed = 2 - candidateIds.length;
      const excludeIds = [productId, ...candidateIds];
      const sameCategoryOrShop = (await sequelize.query(
        `SELECT p.id
         FROM products p
         JOIN product_stocks ps ON ps.product_id = p.id AND ps.shop_id = :shopId
         WHERE p.status = 'active'${marketplaceVisibleSql("p")}
           AND ps.current_stock > 0
           AND p.id NOT IN (:excludeIds)
         ORDER BY (p.category_id = (SELECT category_id FROM products WHERE id = :productId)) DESC, p.selling_price ASC
         LIMIT :needed`,
        { replacements: { shopId, productId, excludeIds, needed }, type: QueryTypes.SELECT }
      )) as any[];

      for (const row of sameCategoryOrShop) {
        candidateIds.push(Number(row.id));
      }
    }

    // 4. Fetch full listing details for the candidates in this shop
    let bundleItems: any[] = [];
    if (candidateIds.length > 0) {
      const candidateRows = (await sequelize.query(
        `SELECT ${LISTING_SELECT} ${LISTING_FROM}
         WHERE p.status = 'active'${marketplaceVisibleSql("p")} AND s.id = :shopId AND p.id IN (:candidateIds)`,
        { replacements: { shopId, candidateIds }, type: QueryTypes.SELECT }
      )) as any[];
      bundleItems = candidateRows.map(toListing);
    }

    const allItems = [currentListing, ...bundleItems];
    const totalOriginalPrice = allItems.reduce((acc, it) => acc + (Number(it.price) || 0), 0);
    const bundleDiscountPercent = 5; // 5% bundle discount
    const bundlePrice = Math.round(totalOriginalPrice * (1 - bundleDiscountPercent / 100));
    const bundleSavings = totalOriginalPrice - bundlePrice;

    return res.json({
      success: true,
      data: {
        primaryProduct: currentListing,
        bundleItems,
        totalOriginalPrice,
        bundleDiscountPercent,
        bundlePrice,
        bundleSavings,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not load bundle recommendations" });
  }
}

import { ProductImage } from "../models";

/**
 * Display order for product photos everywhere: the cover photo first, then the
 * position the owner set (sort_order), then upload order as a tie-breaker.
 */
export const PRODUCT_IMAGE_ORDER: [string, "ASC" | "DESC"][] = [
  ["is_primary", "DESC"],
  ["sort_order", "ASC"],
  ["id", "ASC"],
];

/** SQL ORDER BY for raw queries over product_images (alias "pi"). */
export const PRODUCT_IMAGE_ORDER_SQL = "pi.is_primary DESC, pi.sort_order ASC, pi.id ASC";

/**
 * Include for a product's photos, sorted in display order. `separate` loads them in
 * their own query so the ordering applies even when the parent query is paginated.
 */
export function orderedImagesInclude(attributes?: string[]) {
  return {
    model: ProductImage,
    as: "images",
    separate: true,
    order: PRODUCT_IMAGE_ORDER,
    ...(attributes ? { attributes: Array.from(new Set([...attributes, "product_id", "sort_order"])) } : {}),
  } as any;
}

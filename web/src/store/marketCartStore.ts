import { useEffect } from "react";
import { create } from "zustand";
import {
  addListingToMarketCart,
  getMarketCart,
  setMarketCartItem,
  type MarketCart,
  type MarketListing,
} from "../api/marketplace";
import { usePortalStore } from "./portalStore";

/**
 * One shared source of truth for "how many of this product are in the
 * marketplace cart". Every product card reads its quantity from here, so a
 * product stays selected across re-renders, category switches, search and
 * product refreshes. It only drops back to "Add to Cart" when the quantity
 * really becomes 0 in the cart (removed, set to 0, or the order was placed).
 *
 * Key = `${shopId}:${productId}` (stable ids, never array positions).
 */
export const cartKey = (shopId: number, productId: number) => `${shopId}:${productId}`;

interface MarketCartState {
  qty: Record<string, number>;
  loaded: boolean;
  /** keys with a change still being saved; a reload must not overwrite them */
  pending: Record<string, number>;
  reload: () => Promise<void>;
  setQty: (listing: MarketListing, qty: number) => Promise<void>;
}

function qtyMapFromCart(cart: MarketCart | null | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  for (const g of cart?.groups || []) {
    for (const it of g.cart?.items || []) {
      const k = cartKey(g.shop.id, it.productId);
      map[k] = (map[k] || 0) + Number(it.quantity || 0);
    }
  }
  return map;
}

let reloadSeq = 0;

export const useMarketCartStore = create<MarketCartState>((set, get) => ({
  qty: {},
  loaded: false,
  pending: {},

  async reload() {
    const seq = ++reloadSeq;
    try {
      const cart = await getMarketCart();
      if (seq !== reloadSeq) return; // a newer reload is on its way
      const fresh = qtyMapFromCart(cart);
      const { pending, qty } = get();
      // keep what the customer just tapped while it is still being saved
      for (const k of Object.keys(pending)) {
        if (qty[k] !== undefined) fresh[k] = qty[k];
        else delete fresh[k];
      }
      set({ qty: fresh, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  async setQty(listing, nextQty) {
    const k = cartKey(listing.shop.id, listing.productId);
    const before = get().qty[k] || 0;
    const target = Math.max(0, Math.floor(nextQty));
    if (target === before) return;

    // show the new quantity straight away
    set((s) => {
      const qty = { ...s.qty };
      if (target > 0) qty[k] = target;
      else delete qty[k];
      return { qty, pending: { ...s.pending, [k]: (s.pending[k] || 0) + 1 } };
    });

    try {
      if (before === 0 && target > 0) {
        await addListingToMarketCart(listing, target);
      } else {
        await setMarketCartItem(listing.shop.id, listing.productId, target, {
          name: listing.name,
          brand: listing.brand,
          sku: listing.sku,
          category: listing.category,
          unitPrice: listing.price,
          mrp: listing.mrp,
          discountPercent: listing.discountPercent,
          gstPercent: listing.gstPercent,
          imageUrl: listing.imageUrl,
          availableStock: listing.stock > 0 ? listing.stock : listing.inStock ? 99 : 0,
          shop: listing.shop,
        });
      }
    } catch (err) {
      // put the old quantity back, then let the caller show the error
      set((s) => {
        const qty = { ...s.qty };
        if (before > 0) qty[k] = before;
        else delete qty[k];
        return { qty };
      });
      throw err;
    } finally {
      set((s) => {
        const pending = { ...s.pending };
        if ((pending[k] || 0) <= 1) delete pending[k];
        else pending[k] -= 1;
        return { pending };
      });
      // tell the drawer, badge and cart page; this store reloads from it too
      window.dispatchEvent(new CustomEvent("market-cart-changed"));
    }
  },
}));

// Load once and follow every cart change made anywhere on the site
// (drawer, cart page, product page, login merge, checkout success).
if (typeof window !== "undefined") {
  window.addEventListener("market-cart-changed", () => {
    void useMarketCartStore.getState().reload();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "nsyu.market.guest_cart") void useMarketCartStore.getState().reload();
  });
  // signing in or out switches between the guest cart and the account cart
  usePortalStore.subscribe((s, prev) => {
    if (s.accessToken !== prev.accessToken) void useMarketCartStore.getState().reload();
  });
}

/** Quantity of one product in the cart, read from the shared store. */
export function useMarketCartQty(shopId: number, productId: number): number {
  const loaded = useMarketCartStore((s) => s.loaded);
  useEffect(() => {
    if (!loaded && reloadSeq === 0) void useMarketCartStore.getState().reload();
  }, [loaded]);
  return useMarketCartStore((s) => s.qty[cartKey(shopId, productId)] || 0);
}

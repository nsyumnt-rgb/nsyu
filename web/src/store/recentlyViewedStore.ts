import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface RecentlyViewedItem {
  shopId: number;
  productId: number;
  name: string;
  price: number;
  mrp?: number;
  imageUrl?: string | null;
  category?: string | null;
  shopName?: string;
  shopCode?: string;
  viewedAt: number;
}

interface RecentlyViewedState {
  items: RecentlyViewedItem[];
  addViewedItem: (item: Omit<RecentlyViewedItem, "viewedAt">) => void;
  removeItem: (productId: number) => void;
  clearRecentlyViewed: () => void;
}

export const useRecentlyViewedStore = create<RecentlyViewedState>()(
  persist(
    (set, get) => ({
      items: [],
      addViewedItem: (item) => {
        const { items } = get();
        const filtered = items.filter((i) => i.productId !== item.productId);
        const newItem: RecentlyViewedItem = {
          ...item,
          viewedAt: Date.now(),
        };
        // Keep up to 12 recent items, newest first
        set({ items: [newItem, ...filtered].slice(0, 12) });
      },
      removeItem: (productId) => {
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        }));
      },
      clearRecentlyViewed: () => set({ items: [] }),
    }),
    { name: "nsyu_recently_viewed" }
  )
);

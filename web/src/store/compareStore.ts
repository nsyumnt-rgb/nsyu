import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MarketListing } from "../api/marketplace";

interface CompareState {
  items: MarketListing[];
  isOpen: boolean;
  addItem: (item: MarketListing) => void;
  removeItem: (productId: number) => void;
  clearCompare: () => void;
  setIsOpen: (open: boolean) => void;
}

export const useCompareStore = create<CompareState>()(
  persist(
    (set, get) => ({
      items: [],
      isOpen: false,
      addItem: (item) => {
        const { items } = get();
        if (items.some((i) => i.productId === item.productId)) return;
        if (items.length >= 4) {
          // Replace first if max 4 reached
          set({ items: [...items.slice(1), item], isOpen: true });
        } else {
          set({ items: [...items, item], isOpen: true });
        }
      },
      removeItem: (productId) => {
        set((state) => ({ items: state.items.filter((i) => i.productId !== productId) }));
      },
      clearCompare: () => set({ items: [], isOpen: false }),
      setIsOpen: (isOpen) => set({ isOpen }),
    }),
    { name: "nsyu_market_compare" }
  )
);

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SavedForLaterItem {
  productId: number;
  name: string;
  brand?: string | null;
  sku?: string;
  category?: string | null;
  unitPrice: number;
  mrp?: number;
  discountPercent?: number;
  imageUrl?: string | null;
  availableStock?: number;
  quantity?: number;
  shop: { id: number; name: string; code: string; address?: string | null };
  savedAt: string;
}

interface CartDrawerState {
  isOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  savedForLater: SavedForLaterItem[];
  saveItemForLater: (item: Omit<SavedForLaterItem, "savedAt">) => void;
  removeSavedItem: (shopId: number, productId: number) => void;
  clearSavedItems: () => void;
}

export const useCartDrawerStore = create<CartDrawerState>()(
  persist(
    (set, get) => ({
      isOpen: false,
      openDrawer: () => set({ isOpen: true }),
      closeDrawer: () => set({ isOpen: false }),
      toggleDrawer: () => set((state) => ({ isOpen: !state.isOpen })),
      savedForLater: [],
      saveItemForLater: (item) => {
        const { savedForLater } = get();
        const existingIdx = savedForLater.findIndex(
          (s) => s.shop.id === item.shop.id && s.productId === item.productId
        );
        if (existingIdx >= 0) return;
        const newItem: SavedForLaterItem = {
          ...item,
          savedAt: new Date().toISOString(),
        };
        set({ savedForLater: [newItem, ...savedForLater] });
      },
      removeSavedItem: (shopId, productId) => {
        set((state) => ({
          savedForLater: state.savedForLater.filter(
            (s) => !(s.shop.id === shopId && s.productId === productId)
          ),
        }));
      },
      clearSavedItems: () => set({ savedForLater: [] }),
    }),
    {
      name: "nsyu_saved_for_later",
      partialize: (state) => ({ savedForLater: state.savedForLater }),
    }
  )
);

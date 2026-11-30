import axios from "axios";
import { api, getApiBaseUrl } from "./client";
import { portalApi } from "./portal";

export interface GiftCardItem {
  id: number;
  code: string;
  cardType: "gift_card" | "store_credit";
  initialBalance: number;
  currentBalance: number;
  status: "active" | "redeemed" | "expired" | "cancelled";
  expiryDate?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface ValidatedGiftCard {
  code: string;
  cardType: "gift_card" | "store_credit";
  currentBalance: number;
  initialBalance: number;
  expiryDate?: string | null;
}

export async function validateGiftCardApi(payload: {
  code: string;
  shopId?: number;
}): Promise<{ success: boolean; message: string; data?: ValidatedGiftCard }> {
  const base = getApiBaseUrl();
  const res = await axios.post(`${base}/marketplace/gift-cards/validate`, payload);
  return res.data;
}

export async function listCustomerGiftCardsApi(): Promise<GiftCardItem[]> {
  const res = await portalApi.get<{ success: boolean; data: GiftCardItem[] }>(
    "/customer-portal/gift-cards"
  );
  return res.data?.data || [];
}

export async function issueGiftCardApi(payload: {
  cardType: "gift_card" | "store_credit";
  amount: number;
  customerId?: number;
  customerEmail?: string;
  customerPhone?: string;
  expiryDays?: number;
  notes?: string;
}): Promise<{ success: boolean; message: string; data: GiftCardItem }> {
  const res = await api.post("/gift-cards", payload);
  return res.data;
}

export async function listShopGiftCardsApi(): Promise<GiftCardItem[]> {
  const res = await api.get<{ success: boolean; data: GiftCardItem[] }>("/gift-cards");
  return res.data?.data || [];
}

import { api } from "./client";
import type { ApiEnvelope, MeResponse } from "../types";

export interface LoginResult {
  accountType: "owner" | "employee" | "super_admin";
  isSuperAdmin?: boolean;
  owner?: { id: number; name: string; email: string; is_super_admin?: boolean; role?: string };
  employee?: { id: number; name: string; email: string };
  assignedShopIds?: number[];
  accessToken: string;
  refreshToken: string;
}

export function login(email: string, password: string) {
  return api.post<ApiEnvelope<LoginResult>>("/auth/login", { email, password });
}

export interface SellerApplication {
  name: string;
  email: string;
  password: string;
  phone?: string;
  shopName?: string;
  businessType?: string;
  businessCategory?: string;
  gstin?: string;
  pan?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  description?: string;
}

export function registerOwner(payload: SellerApplication) {
  return api.post<ApiEnvelope<LoginResult>>("/auth/register", payload);
}

export function logout(refreshToken: string) {
  return api.post<ApiEnvelope<null>>("/auth/logout", { refreshToken });
}

export function fetchMe() {
  return api.get<ApiEnvelope<MeResponse>>("/auth/me");
}

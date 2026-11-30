import { api } from "./client";

export interface TicketMessage {
  sender: "customer" | "support";
  senderName: string;
  text: string;
  timestamp: string;
}

export interface SupportTicket {
  id: number;
  ticket_number: string;
  shop_id: number;
  customer_id: number;
  customer_name: string;
  customer_phone?: string | null;
  customer_email?: string | null;
  order_id?: number | null;
  category: "general" | "order" | "billing" | "delivery" | "return" | string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved" | "closed";
  subject: string;
  message: string;
  messages: TicketMessage[];
  assigned_to?: number | null;
  resolved_at?: string | null;
  createdAt: string;
  updatedAt: string;
  shop?: {
    id: number;
    name: string;
    code: string;
    phone?: string | null;
    email?: string | null;
  };
}

export interface TicketFilterParams {
  status?: string;
  category?: string;
  priority?: string;
}

export async function listShopTicketsApi(params?: TicketFilterParams): Promise<SupportTicket[]> {
  const res = await api.get<{ success: boolean; data: SupportTicket[] }>("/tickets", { params });
  return res.data?.data || [];
}

export async function getShopTicketDetailApi(id: number): Promise<SupportTicket | null> {
  const res = await api.get<{ success: boolean; data: SupportTicket }>(`/tickets/${id}`);
  return res.data?.data || null;
}

export async function replyShopTicketApi(
  id: number,
  payload: { text?: string; status?: string }
): Promise<SupportTicket> {
  const res = await api.post<{ success: boolean; data: SupportTicket }>(`/tickets/${id}/reply`, payload);
  return res.data?.data;
}

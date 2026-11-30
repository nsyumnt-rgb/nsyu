import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  listCustomerTicketsApi,
  createCustomerTicketApi,
  replyCustomerTicketApi,
  listPortalOrdersApi,
  type SupportTicketItem,
} from "../../api/portal";

const CATEGORY_MAP: Record<string, { label: string; icon: string }> = {
  order_status: { label: "Order Status", icon: "📦" },
  delivery_delay: { label: "Delivery Delay", icon: "🚚" },
  payment_issue: { label: "Payment Issue", icon: "💳" },
  return_refund: { label: "Return & Refund", icon: "↩" },
  product_defect: { label: "Product Defect", icon: "⚠️" },
  general: { label: "General Inquiry", icon: "💬" },
};

export default function PortalTickets() {
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<"all" | "active" | "resolved">("all");
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketItem | null>(null);

  // New Ticket Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("medium");
  const [orderId, setOrderId] = useState<number | "">("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Reply state
  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);

  const loadTickets = async () => {
    try {
      const data = await listCustomerTicketsApi();
      setTickets(data);
      if (selectedTicket) {
        const updated = data.find((t) => t.id === selectedTicket.id);
        if (updated) setSelectedTicket(updated);
      }
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    listPortalOrdersApi({ limit: 10 }).then((res) => {
      setOrders(res.data || []);
    }).catch(() => {});
  }, []);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;

    setSubmitting(true);
    setModalError(null);
    try {
      await createCustomerTicketApi({
        subject: subject.trim(),
        category,
        priority,
        message: message.trim(),
        orderId: orderId ? Number(orderId) : undefined,
      });
      setIsModalOpen(false);
      setSubject("");
      setMessage("");
      setOrderId("");
      await loadTickets();
    } catch (err: any) {
      setModalError(err.response?.data?.message || "Failed to create support ticket");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;

    setReplying(true);
    try {
      await replyCustomerTicketApi(selectedTicket.id, replyText.trim());
      setReplyText("");
      await loadTickets();
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to send reply");
    } finally {
      setReplying(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (filterTab === "active") return t.status === "open" || t.status === "in_progress";
    if (filterTab === "resolved") return t.status === "resolved" || t.status === "closed";
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-navy-950 flex items-center gap-2">
            <span>🎫</span> Customer Support & Tickets
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Need help with an order, delivery, or product? Raise a support ticket directly with your shop.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-2 shrink-0 self-start sm:self-auto"
        >
          <span>+</span>
          <span>Raise New Ticket</span>
        </button>
      </div>

      {/* Main Content Layout: Tickets List on Left, Thread Detail on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1.8fr] gap-6 items-start">
        {/* Left Column: Tickets List */}
        <div className="space-y-4">
          {/* Filter Pills */}
          <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`flex-1 py-1.5 rounded-lg transition ${filterTab === "all" ? "bg-white shadow-2xs text-navy-950" : "text-slate-600 hover:text-slate-900"}`}
            >
              All ({tickets.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("active")}
              className={`flex-1 py-1.5 rounded-lg transition ${filterTab === "active" ? "bg-white shadow-2xs text-brand-700 font-bold" : "text-slate-600 hover:text-slate-900"}`}
            >
              Active ({tickets.filter((t) => t.status === "open" || t.status === "in_progress").length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("resolved")}
              className={`flex-1 py-1.5 rounded-lg transition ${filterTab === "resolved" ? "bg-white shadow-2xs text-emerald-700 font-bold" : "text-slate-600 hover:text-slate-900"}`}
            >
              Resolved ({tickets.filter((t) => t.status === "resolved" || t.status === "closed").length})
            </button>
          </div>

          {/* Tickets Cards */}
          {loading ? (
            <div className="card p-8 text-center text-xs text-slate-400">Loading your tickets…</div>
          ) : filteredTickets.length === 0 ? (
            <div className="card p-8 text-center space-y-2">
              <div className="text-3xl">🎫</div>
              <p className="text-sm font-bold text-slate-800">No support tickets found</p>
              <p className="text-xs text-slate-500">
                {filterTab === "all"
                  ? "You have not raised any support requests yet. Everything looks good!"
                  : "No tickets in this tab."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTickets.map((t) => {
                const isSelected = selectedTicket?.id === t.id;
                const cat = CATEGORY_MAP[t.category] || CATEGORY_MAP.general;
                const isResolved = t.status === "resolved" || t.status === "closed";

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicket(t)}
                    className={`card p-4 cursor-pointer transition text-xs space-y-2 ${
                      isSelected
                        ? "border-brand-500 ring-2 ring-brand-500/20 bg-brand-50/20"
                        : "hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-600 text-[11px] bg-slate-100 px-2 py-0.5 rounded">
                        {t.ticket_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          isResolved
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : t.status === "in_progress"
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {t.status.replace("_", " ")}
                      </span>
                    </div>

                    <h3 className="font-bold text-navy-950 text-sm truncate">{t.subject}</h3>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      <span className="flex items-center gap-1">
                        <span>{cat.icon}</span>
                        <span>{cat.label}</span>
                      </span>
                      <span>
                        {new Date(t.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Active Ticket Conversation Thread */}
        <div className="card p-5 sm:p-6 space-y-5 min-h-[420px] flex flex-col justify-between">
          {selectedTicket ? (
            <>
              {/* Ticket Header */}
              <div className="pb-4 border-b border-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
                      {selectedTicket.ticket_number}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {CATEGORY_MAP[selectedTicket.category]?.label || "General"}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                      selectedTicket.status === "resolved" || selectedTicket.status === "closed"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {selectedTicket.status.replace("_", " ")}
                  </span>
                </div>

                <h2 className="text-base sm:text-lg font-black text-navy-950">{selectedTicket.subject}</h2>

                {selectedTicket.order_id && (
                  <div className="text-xs text-brand-700 font-semibold flex items-center gap-1.5">
                    <span>📦 Linked Order:</span>
                    <Link to={`/portal/orders/${selectedTicket.order_id}`} className="underline hover:text-brand-900">
                      View Order #{selectedTicket.order_id} &rarr;
                    </Link>
                  </div>
                )}
              </div>

              {/* Messages Bubble Thread */}
              <div className="flex-1 overflow-y-auto space-y-3 py-2 max-h-[400px]">
                {((selectedTicket.messages as any[]) || []).map((m: any, idx: number) => {
                  const isMe = m.sender === "customer";
                  return (
                    <div
                      key={idx}
                      className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                    >
                      <div className="text-[10.5px] text-slate-400 mb-1 px-1">
                        {isMe ? "You" : m.senderName || "Support"} ·{" "}
                        {new Date(m.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      </div>
                      <div
                        className={`max-w-[85%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                          isMe
                            ? "bg-brand-600 text-white rounded-tr-xs"
                            : "bg-slate-100 text-navy-950 rounded-tl-xs border border-slate-200/80"
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply Box */}
              {selectedTicket.status !== "closed" ? (
                <form onSubmit={handleSendReply} className="pt-3 border-t border-slate-100 flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type your reply to support…"
                    className="input text-xs flex-1 h-10"
                  />
                  <button
                    type="submit"
                    disabled={replying || !replyText.trim()}
                    className="px-4 h-10 rounded-xl bg-brand-600 text-white font-bold text-xs hover:bg-brand-700 transition disabled:opacity-50"
                  >
                    {replying ? "Sending…" : "Reply"}
                  </button>
                </form>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                  This support ticket is closed.
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400">
              <span className="text-4xl mb-2">👈</span>
              <p className="text-sm font-semibold text-slate-700">Select a ticket to view conversation</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">
                Click any ticket on the left to read responses from the support team or send a reply.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Raise New Ticket Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy-950/70 backdrop-blur-xs animate-fade-in" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] flex flex-col shadow-pop overflow-hidden animate-scale-in text-navy-900">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-base font-bold text-navy-950">Raise Support Ticket</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-medium">
                  {modalError}
                </div>
              )}

              {/* Category */}
              <div>
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1.5">
                  Issue Category
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.entries(CATEGORY_MAP).map(([key, val]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategory(key)}
                      className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 ${
                        category === key
                          ? "border-brand-600 bg-brand-50/60 ring-2 ring-brand-500/20 text-brand-900 font-bold"
                          : "border-slate-200 hover:bg-slate-50 text-slate-600 font-medium"
                      }`}
                    >
                      <span className="text-base">{val.icon}</span>
                      <span className="text-xs truncate">{val.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Subject */}
              <div>
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1">
                  Subject / Summary
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Order #ORD-1029 delivery delay query"
                  className="input h-10 w-full text-xs"
                />
              </div>

              {/* Linked Order (Optional) */}
              <div>
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1">
                  Related Order (Optional)
                </label>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value ? Number(e.target.value) : "")}
                  className="input h-10 w-full text-xs"
                >
                  <option value="">-- No specific order linked --</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      Order #{o.order_number} (₹{Number(o.total_amount).toLocaleString("en-IN")}) · {o.status}
                    </option>
                  ))}
                </select>
              </div>

              {/* Message Details */}
              <div>
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1">
                  Detailed Explanation
                </label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Please describe your issue in detail so our support staff can resolve it quickly..."
                  className="input p-3 w-full text-xs leading-relaxed"
                />
              </div>

              {/* Priority */}
              <div>
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1">
                  Urgency Level
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="input h-10 w-full text-xs"
                >
                  <option value="low">Low Priority (General question)</option>
                  <option value="medium">Medium Priority (Standard support)</option>
                  <option value="high">High Priority (Delivery or order query)</option>
                  <option value="urgent">Urgent (Payment or critical defect)</option>
                </select>
              </div>

              {/* Actions */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !subject.trim() || !message.trim()}
                  className="px-5 py-2 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Submitting…" : "Create Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

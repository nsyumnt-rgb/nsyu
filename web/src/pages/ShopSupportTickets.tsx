import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  listShopTicketsApi,
  replyShopTicketApi,
  type SupportTicket,
} from "../api/tickets";
import { apiErrorMessage } from "../api/client";

export default function ShopSupportTickets() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [replyText, setReplyText] = useState<string>("");
  const [submittingReply, setSubmittingReply] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchTickets = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listShopTicketsApi({
        status: statusFilter !== "all" ? statusFilter : undefined,
        category: categoryFilter !== "all" ? categoryFilter : undefined,
      });
      setTickets(data);
      if (selectedTicket) {
        const updated = data.find((t) => t.id === selectedTicket.id);
        if (updated) setSelectedTicket(updated);
      } else if (data.length > 0) {
        setSelectedTicket(data[0]);
      }
    } catch (err: any) {
      setErrorMsg(apiErrorMessage(err, "Failed to load support tickets"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, categoryFilter]);

  const handleSendReply = async (newStatus?: string) => {
    if (!selectedTicket) return;
    if (!replyText.trim() && !newStatus) return;

    setSubmittingReply(true);
    try {
      const updated = await replyShopTicketApi(selectedTicket.id, {
        text: replyText.trim() || undefined,
        status: newStatus || undefined,
      });
      setSelectedTicket(updated);
      setReplyText("");
      setSuccessMsg("Reply sent & ticket updated!");
      setTimeout(() => setSuccessMsg(null), 3000);

      // Refresh list in background
      const data = await listShopTicketsApi({
        status: statusFilter !== "all" ? statusFilter : undefined,
        category: categoryFilter !== "all" ? categoryFilter : undefined,
      });
      setTickets(data);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Could not send reply"));
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleStatusChange = async (status: string) => {
    if (!selectedTicket) return;
    try {
      const updated = await replyShopTicketApi(selectedTicket.id, { status });
      setSelectedTicket(updated);
      setSuccessMsg(`Status updated to ${status.replace("_", " ").toUpperCase()}`);
      setTimeout(() => setSuccessMsg(null), 3000);

      // Refresh list
      const data = await listShopTicketsApi({
        status: statusFilter !== "all" ? statusFilter : undefined,
        category: categoryFilter !== "all" ? categoryFilter : undefined,
      });
      setTickets(data);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Could not update ticket status"));
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.ticket_number.toLowerCase().includes(q) ||
      t.customer_name.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q) ||
      (t.customer_phone && t.customer_phone.includes(q))
    );
  });

  const openCount = tickets.filter((t) => t.status === "open").length;
  const inProgressCount = tickets.filter((t) => t.status === "in_progress").length;
  const resolvedCount = tickets.filter((t) => t.status === "resolved" || t.status === "closed").length;

  return (
    <div className="space-y-6">
      {/* Top Header & Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="card p-4 sm:p-5 border border-slate-200/80 bg-white">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Tickets</div>
          <div className="mt-2 text-2xl font-black text-navy-950">{tickets.length}</div>
          <p className="text-[11px] text-slate-500 mt-0.5">All customer inquiries</p>
        </div>

        <div className="card p-4 sm:p-5 bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-soft">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-100 flex items-center justify-between">
            <span>Needs Response</span>
            <span>🔔</span>
          </div>
          <div className="mt-2 text-2xl font-black">{openCount}</div>
          <p className="text-[11px] text-amber-100 mt-0.5">Open & unaddressed</p>
        </div>

        <div className="card p-4 sm:p-5 bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-soft">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-100 flex items-center justify-between">
            <span>In Progress</span>
            <span>⚙️</span>
          </div>
          <div className="mt-2 text-2xl font-black">{inProgressCount}</div>
          <p className="text-[11px] text-blue-100 mt-0.5">Active conversations</p>
        </div>

        <div className="card p-4 sm:p-5 bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-brand">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-100 flex items-center justify-between">
            <span>Resolved</span>
            <span>✓</span>
          </div>
          <div className="mt-2 text-2xl font-black">{resolvedCount}</div>
          <p className="text-[11px] text-emerald-100 mt-0.5">Closed customer tickets</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 border border-slate-200/80">
        <div className="flex flex-wrap items-center gap-2">
          {["all", "open", "in_progress", "resolved", "closed"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition ${
                statusFilter === st
                  ? "bg-navy-950 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st === "in_progress" ? "In Progress" : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="input text-xs py-1.5 w-36"
          >
            <option value="all">All Categories</option>
            <option value="general">General</option>
            <option value="order">Order Inquiry</option>
            <option value="billing">Billing & Payment</option>
            <option value="delivery">Delivery</option>
            <option value="return">Return & Exchange</option>
          </select>

          <input
            type="text"
            placeholder="Search ticket # or customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input text-xs py-1.5 w-full sm:w-56"
          />

          <button
            type="button"
            onClick={fetchTickets}
            className="btn-secondary text-xs px-3 py-1.5 shrink-0"
            disabled={loading}
          >
            {loading ? "..." : "↻"}
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
          ✓ {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
          ✕ {errorMsg}
        </div>
      )}

      {/* Master-Detail Ticket Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Side: Ticket List (5 cols) */}
        <div className="lg:col-span-5 card overflow-hidden border border-slate-200/90 divide-y divide-slate-100 max-h-[750px] flex flex-col">
          <div className="p-3.5 bg-slate-50/80 font-bold text-xs text-navy-950 flex items-center justify-between border-b border-slate-200">
            <span>Ticket Queue</span>
            <span className="text-slate-400 font-semibold">{filteredTickets.length} found</span>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
            {loading ? (
              <div className="p-12 text-center text-xs text-slate-400">Loading tickets...</div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                No tickets match your active filter.
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = selectedTicket?.id === t.id;
                const lastMsg = t.messages?.[t.messages.length - 1];

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicket(t)}
                    className={`p-3.5 transition cursor-pointer text-left space-y-1.5 ${
                      isSelected
                        ? "bg-brand-50/70 border-l-4 border-brand-700"
                        : "hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-xs text-slate-800">
                        {t.ticket_number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            t.priority === "urgent"
                              ? "bg-rose-100 text-rose-800"
                              : t.priority === "high"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {t.priority}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            t.status === "open"
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : t.status === "in_progress"
                              ? "bg-blue-50 text-blue-800 border border-blue-200"
                              : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          }`}
                        >
                          {t.status.replace("_", " ")}
                        </span>
                      </div>
                    </div>

                    <div className="font-bold text-xs text-navy-950 truncate">{t.subject}</div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700">{t.customer_name}</span>
                      <span className="text-slate-400">
                        {new Date(t.createdAt).toLocaleDateString("en-IN", {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    </div>

                    {lastMsg && (
                      <p className="text-[11px] text-slate-400 line-clamp-1 italic">
                        {lastMsg.sender === "support" ? "You: " : "Customer: "}
                        {lastMsg.text}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: Conversation & Resolution Desk (7 cols) */}
        <div className="lg:col-span-7 card overflow-hidden border border-slate-200/90 flex flex-col min-h-[550px] max-h-[750px]">
          {selectedTicket ? (
            <>
              {/* Header */}
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono font-bold text-brand-700">
                      {selectedTicket.ticket_number}
                    </span>
                    <h3 className="text-sm sm:text-base font-extrabold text-navy-950 mt-0.5">
                      {selectedTicket.subject}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={selectedTicket.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="input text-xs py-1 font-bold rounded-lg border-slate-300 capitalize"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-1 border-t border-slate-200/60">
                  <span className="font-semibold text-slate-900">
                    👤 {selectedTicket.customer_name}
                  </span>
                  {selectedTicket.customer_phone && (
                    <span className="font-mono text-slate-500">
                      📞 {selectedTicket.customer_phone}
                    </span>
                  )}
                  {selectedTicket.order_id && (
                    <Link
                      to={`/app/orders?search=${selectedTicket.order_id}`}
                      className="font-bold text-brand-700 hover:underline flex items-center gap-1"
                    >
                      📦 Order #{selectedTicket.order_id} &rarr;
                    </Link>
                  )}
                  <span className="capitalize px-2 py-0.5 rounded-md bg-slate-200/70 text-[10.5px] font-semibold text-slate-700">
                    {selectedTicket.category}
                  </span>
                </div>
              </div>

              {/* Chat Thread */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/40">
                {selectedTicket.messages && selectedTicket.messages.length > 0 ? (
                  selectedTicket.messages.map((m, idx) => {
                    const isStaff = m.sender === "support";
                    return (
                      <div
                        key={idx}
                        className={`flex flex-col ${isStaff ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-400">
                          <span className="font-bold text-slate-700">{m.senderName}</span>
                          <span>&bull;</span>
                          <span>
                            {new Date(m.timestamp).toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs shadow-2xs leading-relaxed whitespace-pre-wrap ${
                            isStaff
                              ? "bg-brand-700 text-white rounded-tr-none"
                              : "bg-white text-slate-800 border border-slate-200 rounded-tl-none"
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-10 text-xs text-slate-400">
                    No conversation history.
                  </div>
                )}
              </div>

              {/* Reply Box */}
              <div className="p-3.5 border-t border-slate-200 bg-white space-y-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type an official support reply to the customer..."
                  rows={3}
                  className="w-full text-xs p-3 border border-slate-200 rounded-xl outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600 resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingReply || !replyText.trim()}
                      onClick={() => handleSendReply("resolved")}
                      className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 text-xs font-bold hover:bg-emerald-50 transition disabled:opacity-40"
                    >
                      Reply & Resolve
                    </button>
                    <button
                      type="button"
                      disabled={submittingReply || !replyText.trim()}
                      onClick={() => handleSendReply("in_progress")}
                      className="px-3 py-1.5 rounded-lg border border-blue-600 text-blue-700 text-xs font-bold hover:bg-blue-50 transition disabled:opacity-40"
                    >
                      Reply & In Progress
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={submittingReply || !replyText.trim()}
                    onClick={() => handleSendReply()}
                    className="btn-primary text-xs px-4 py-1.5 rounded-lg shadow-sm disabled:opacity-40"
                  >
                    {submittingReply ? "Sending..." : "Send Reply &rarr;"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-12 text-center text-xs text-slate-400">
              Select a customer support ticket from the list to view and reply.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

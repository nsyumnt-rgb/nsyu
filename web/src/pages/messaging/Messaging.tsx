import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { SuiteKpiCard, Toast, Icon } from "../../components/ui";
import { messagingApi, type MessagingSettings, type Readiness } from "../../api/messaging";
import { apiErrorMessage } from "../../api/client";
import Composer from "./Composer";
import History from "./History";
import Templates from "./Templates";
import Automations from "./Automations";
import Channels from "./Channels";
import AbandonedCartsTab from "./AbandonedCartsTab";

type Tab = "compose" | "history" | "templates" | "automations" | "channels" | "abandoned";
const TABS: { key: Tab; label: string }[] = [
  { key: "compose", label: "Compose" },
  { key: "history", label: "History" },
  { key: "templates", label: "Templates" },
  { key: "automations", label: "Automations" },
  { key: "channels", label: "Channels" },
  { key: "abandoned", label: "Abandoned Carts" },
];

export interface MessagingCtx {
  readiness: Readiness | null;
  settings: MessagingSettings | null;
  variables: { key: string; label: string }[];
  reload: () => Promise<void>;
  toast: (text: string, ok?: boolean) => void;
  goTo: (tab: Tab) => void;
}

export function ChannelPill({ ready, label, reason }: { ready: boolean; label: string; reason?: string }) {
  return (
    <span title={reason} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold ring-1 ring-inset ${ready ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15" : "bg-slate-100 text-slate-500 ring-slate-500/10"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${ready ? "bg-emerald-500" : "bg-slate-400"}`} />
      {label} {ready ? "ready" : "not ready"}
    </span>
  );
}

export default function Messaging() {
  const { tab: tabParam } = useParams();
  const navigate = useNavigate();
  const tab: Tab = (TABS.find((t) => t.key === tabParam)?.key as Tab) || "compose";
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof messagingApi.overview>> | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [loadErr, setLoadErr] = useState("");

  const toast = useCallback((text: string, ok = true) => {
    setToastMsg({ text, ok });
    window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const reload = useCallback(async () => {
    try {
      setOverview(await messagingApi.overview());
      setLoadErr("");
    } catch (err) {
      setLoadErr(apiErrorMessage(err, "Could not load messaging"));
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const ctx: MessagingCtx = {
    readiness: overview?.readiness || null,
    settings: overview?.settings || null,
    variables: overview?.variables || [],
    reload,
    toast,
    goTo: (t) => navigate(`/app/messaging/${t}`),
  };

  const sum = (ch: "whatsapp" | "email", keys: string[]) => keys.reduce((a, k) => a + (overview?.counts?.[ch]?.[k] || 0), 0);
  const delivered = ["sent", "delivered", "read"];

  const waSent = sum("whatsapp", delivered);
  const emailSent = sum("email", delivered);
  const failedTotal = sum("whatsapp", ["failed"]) + sum("email", ["failed"]);

  return (
    <div className="space-y-3 page-enter pb-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#16314F] text-white flex items-center justify-center shadow-xs shrink-0">
            <Icon name="message" className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#0B1E36] tracking-tight leading-tight">
              Messages
            </h1>
            <p className="text-xs text-slate-500 font-medium truncate">
              View and manage customer and system messages
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {overview && (
            <div className="hidden sm:flex items-center gap-1.5">
              <ChannelPill label="WhatsApp" ready={overview.readiness.whatsapp.ready} reason={overview.readiness.whatsapp.reason} />
              <ChannelPill label="Email" ready={overview.readiness.email.ready} reason={overview.readiness.email.reason} />
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate("/app/messaging/compose")}
            className="px-3.5 py-2 rounded-xl bg-[#0D8A58] hover:bg-[#0A7047] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <Icon name="send" className="w-3.5 h-3.5" /> New Message
          </button>
        </div>
      </div>

      {/* 4 Executive Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <SuiteKpiCard
          tone="blue"
          icon="message"
          label="WhatsApp Sent · 30d"
          value={!overview ? "—" : waSent.toLocaleString("en-IN")}
          hint={<span className="text-emerald-700">{overview?.counts?.whatsapp?.read || 0} read</span>}
          loading={!overview}
          onClick={() => navigate("/app/messaging/history?channel=whatsapp")}
        />
        <SuiteKpiCard
          tone="emerald"
          icon="mail"
          label="Emails Sent · 30d"
          value={!overview ? "—" : emailSent.toLocaleString("en-IN")}
          hint={<span className="text-slate-500">via Gmail / SMTP</span>}
          loading={!overview}
          onClick={() => navigate("/app/messaging/history?channel=email")}
        />
        <SuiteKpiCard
          tone="violet"
          icon="alert"
          label="Failed · 30d"
          value={!overview ? "—" : failedTotal.toLocaleString("en-IN")}
          hint={<span className="text-rose-600">Open history to retry</span>}
          loading={!overview}
          onClick={() => navigate("/app/messaging/history?status=failed")}
        />
        <SuiteKpiCard
          tone="amber"
          icon="clock"
          label="Scheduled"
          value={!overview ? "—" : (overview?.scheduled ?? 0).toLocaleString("en-IN")}
          hint={<span className="text-amber-700">One-off &amp; recurring</span>}
          loading={!overview}
          onClick={() => navigate("/app/messaging/history?view=scheduled")}
        />
      </div>

      {loadErr && (
        <div className="card p-3 flex items-start gap-2.5 text-xs text-rose-700 bg-rose-50/60 border-rose-200">
          <Icon name="alert" className="w-4 h-4 mt-0.5 shrink-0" /> {loadErr}
        </div>
      )}

      {/* Pill Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => navigate(`/app/messaging/${t.key}`)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                on
                  ? "bg-[#0D7A50] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div key={tab} className="animate-fade-in">
        {tab === "compose" && <Composer ctx={ctx} />}
        {tab === "history" && <History ctx={ctx} />}
        {tab === "templates" && <Templates ctx={ctx} />}
        {tab === "automations" && <Automations ctx={ctx} />}
        {tab === "channels" && <Channels ctx={ctx} />}
        {tab === "abandoned" && <AbandonedCartsTab ctx={ctx} />}
      </div>

      {toastMsg && <Toast text={toastMsg.text} ok={toastMsg.ok} />}
    </div>
  );
}

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fetchMe, logout as logoutApi } from "../api/auth";
import { useAuthStore } from "../store/authStore";
import { markLoggedOut } from "../utils/afterLogout";

/**
 * Shown instead of the dashboard while the owner's shop waits for the
 * super admin. "Check status" asks the server again; once approved the
 * dashboard opens.
 */
export default function SellerPending() {
  const navigate = useNavigate();
  const approval = useAuthStore((s) => s.sellerApproval);
  const owner = useAuthStore((s) => s.owner);
  const setMe = useAuthStore((s) => s.setMe);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const storeLogout = useAuthStore((s) => s.logout);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function checkStatus() {
    setChecking(true);
    setNote(null);
    try {
      const res = await fetchMe();
      const me = res.data.data!;
      setMe(me);
      if (me.sellerApproval) setNote("Still under review. We'll let you know as soon as it's approved.");
    } catch {
      setNote("Couldn't check right now. Please try again in a moment.");
    } finally {
      setChecking(false);
    }
  }

  async function signOut() {
    if (refreshToken) {
      try {
        await logoutApi(refreshToken);
      } catch {
        /* ignore */
      }
    }
    markLoggedOut();
    storeLogout();
    navigate("/", { replace: true });
  }

  const submitted = approval?.submittedAt
    ? new Date(approval.submittedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : null;

  const steps = [
    { title: "Application submitted", text: submitted ? `On ${submitted}` : "Received", state: "done" },
    { title: "Under review", text: "Our team is checking your details, usually within 1–2 working days.", state: "current" },
    { title: "Shop goes live", text: "Billing, products, orders and your online store unlock.", state: "next" },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 sm:px-8">
        <Link to="/" className="inline-flex items-center gap-2.5" aria-label="NSYU home">
          <span className="w-9 h-9 rounded-xl bg-brand-gradient text-white font-black flex items-center justify-center">N</span>
          <span className="text-[17px] font-extrabold tracking-tight text-navy-950">
            NSYU<span className="text-emerald-600">.</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={signOut}
          className="text-[13px] font-semibold text-slate-600 hover:text-rose-600 px-3 py-2 rounded-lg hover:bg-rose-50 transition cursor-pointer"
        >
          Log out
        </button>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 sm:px-8 pt-8 pb-6 text-center border-b border-slate-100">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[12px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Approval pending
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-navy-900">Your shop is under review</h1>
            <p className="mt-2 text-[14px] text-slate-600 leading-relaxed">
              Thanks{owner?.name ? `, ${owner.name.split(" ")[0]}` : ""}! We've received your application
              {approval?.shop?.name ? (
                <>
                  {" "}for <strong className="text-slate-900">{approval.shop.name}</strong>
                </>
              ) : null}
              . You'll get access to your dashboard as soon as it's approved.
            </p>
          </div>

          <ol className="px-6 sm:px-8 py-6 space-y-5">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3.5">
                <div className="flex flex-col items-center">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold ${
                      s.state === "done"
                        ? "bg-emerald-600 text-white"
                        : s.state === "current"
                          ? "bg-amber-100 text-amber-700 ring-4 ring-amber-50"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {s.state === "done" ? "✓" : i + 1}
                  </span>
                  {i < steps.length - 1 && <span className="w-px flex-1 bg-slate-200 mt-1" />}
                </div>
                <div className="pb-1">
                  <p className={`text-[14px] font-semibold ${s.state === "next" ? "text-slate-400" : "text-slate-900"}`}>{s.title}</p>
                  <p className="text-[13px] text-slate-500">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          {approval?.shop && (
            <div className="mx-6 sm:mx-8 mb-6 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-[13px] flex items-center justify-between gap-3">
              <span className="text-slate-500">Shop code</span>
              <span className="font-mono font-semibold text-slate-800">{approval.shop.code}</span>
            </div>
          )}

          {note && <p className="mx-6 sm:mx-8 mb-4 text-[13px] text-slate-600 text-center">{note}</p>}

          <div className="px-6 sm:px-8 pb-8 grid sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={checkStatus}
              disabled={checking}
              className="h-11 bg-[#047857] hover:bg-[#065f46] disabled:opacity-60 text-white font-semibold rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {checking ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : null}
              Check status
            </button>
            <Link
              to="/"
              className="h-11 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl text-sm transition flex items-center justify-center"
            >
              Go to marketplace
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

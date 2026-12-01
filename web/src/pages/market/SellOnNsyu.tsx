import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { registerOwner, type SellerApplication } from "../../api/auth";
import { apiErrorMessage } from "../../api/client";
import { useAuthStore } from "../../store/authStore";

/**
 * "Sell on NSYU": full seller registration. The account is created right away
 * and the shop waits for super admin approval; until then the seller sees an
 * "under review" screen after signing in.
 */

const BUSINESS_TYPES = [
  "Retail shop",
  "Wholesale / distributor",
  "Manufacturer",
  "Brand / reseller",
  "Online seller",
  "Other",
];

const CATEGORY_SUGGESTIONS = [
  "Mobile accessories",
  "Electronics",
  "Computer & IT",
  "Grocery & FMCG",
  "Fashion & apparel",
  "Footwear",
  "Home & kitchen",
  "Beauty & personal care",
  "Pharmacy",
  "Stationery & books",
  "Hardware & tools",
  "Toys & sports",
];

const STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
  "West Bengal",
];

type Form = Required<SellerApplication> & { confirmPassword: string };

const EMPTY: Form = {
  name: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  shopName: "",
  businessType: "",
  businessCategory: "",
  gstin: "",
  pan: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  description: "",
};

const labelCls = "block text-[13px] font-semibold text-slate-700 mb-1.5";
const inputCls =
  "w-full h-11 px-3.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 outline-none transition";

/** Field-level checks; returns a message per field that is wrong. */
function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {};
  if (!f.name.trim()) e.name = "Enter your full name";
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Enter a valid email";
  const digits = f.phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 12 || !/^[6-9]\d{9}$/.test(digits.slice(-10)))
    e.phone = "Enter a 10-digit mobile number";
  if (f.password.length < 6) e.password = "At least 6 characters";
  if (f.confirmPassword !== f.password) e.confirmPassword = "Passwords don't match";
  if (!f.shopName.trim()) e.shopName = "Enter your shop or business name";
  if (!f.businessType) e.businessType = "Choose a business type";
  if (!f.businessCategory.trim()) e.businessCategory = "What do you sell?";
  if (f.gstin.trim() && !/^[0-9]{2}[A-Z0-9]{13}$/.test(f.gstin.trim().toUpperCase())) e.gstin = "15 characters, e.g. 09ABCDE1234F1Z5";
  if (f.pan.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(f.pan.trim().toUpperCase())) e.pan = "Looks like ABCDE1234F";
  if (!f.address.trim()) e.address = "Enter the shop address";
  if (!f.city.trim()) e.city = "Enter the city";
  if (!f.state) e.state = "Choose the state";
  if (!/^[1-9][0-9]{5}$/.test(f.pincode.trim())) e.pincode = "6-digit PIN code";
  return e;
}

export default function SellOnNsyu() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [form, setForm] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = touched ? validate(form) : {};
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    const found = validate(form);
    if (Object.keys(found).length > 0) {
      const first = document.getElementById(`sell-${Object.keys(found)[0]}`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      (first as HTMLInputElement | null)?.focus?.();
      return;
    }
    if (!agree) {
      setError("Please confirm the details are correct to continue.");
      return;
    }

    setLoading(true);
    try {
      const { confirmPassword: _skip, ...payload } = form;
      const res = await registerOwner({
        ...payload,
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        phone: payload.phone.replace(/\D/g, "").slice(-10),
        shopName: payload.shopName.trim(),
        gstin: payload.gstin.trim().toUpperCase(),
        pan: payload.pan.trim().toUpperCase(),
        pincode: payload.pincode.trim(),
      });
      const data: any = res.data.data!;
      setSession(data.accessToken, data.refreshToken, "owner");
      navigate("/app", { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not submit your registration. Please try again."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setLoading(false);
    }
  }

  const field = (
    k: keyof Form,
    label: string,
    input: React.ReactNode,
    hint?: string,
  ) => (
    <div>
      <label htmlFor={`sell-${k}`} className={labelCls}>
        {label}
      </label>
      {input}
      {errors[k] ? (
        <p className="mt-1 text-[12px] font-medium text-rose-600">{errors[k]}</p>
      ) : hint ? (
        <p className="mt-1 text-[12px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
  const bad = (k: keyof Form) => (errors[k] ? " border-rose-300 focus:border-rose-500 focus:ring-rose-500/10" : "");

  return (
    <div className="bg-slate-50/60">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8 lg:gap-12 items-start">
        {/* Intro */}
        <aside className="lg:sticky lg:top-24">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[12px] font-semibold">
            Sell on NSYU
          </span>
          <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-navy-900 leading-tight">
            Open your shop on NSYU
          </h1>
          <p className="mt-3 text-[15px] text-slate-600 leading-relaxed">
            Reach customers near you, take online orders and run billing, stock and khata from one place.
          </p>

          <ol className="mt-7 space-y-4">
            {[
              ["Fill in your details", "Owner, business and shop address."],
              ["We review your application", "Our team checks the details, usually within 1–2 working days."],
              ["Start selling", "Once approved, your shop goes live and the dashboard unlocks."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="w-8 h-8 shrink-0 rounded-full bg-[#047857] text-white text-sm font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">{t}</p>
                  <p className="text-[13px] text-slate-500">{d}</p>
                </div>
              </li>
            ))}
          </ol>

          <p className="mt-7 text-[13px] text-slate-500">
            Already registered?{" "}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("open-login-modal", { detail: { tab: "staff" } }))}
              className="font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Sign in as owner
            </button>
          </p>
        </aside>

        {/* Form */}
        <form onSubmit={submit} noValidate className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          {error && (
            <div role="alert" className="m-5 sm:m-7 mb-0 sm:mb-0 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] font-medium">
              {error}
            </div>
          )}

          <section className="p-5 sm:p-7 space-y-4">
            <h2 className="text-[15px] font-bold text-navy-900">1. Owner details</h2>
            {field("name", "Full name *", <input id="sell-name" autoComplete="name" className={inputCls + bad("name")} value={form.name} onChange={set("name")} placeholder="Rahul Sharma" />)}
            <div className="grid sm:grid-cols-2 gap-4">
              {field("email", "Email *", <input id="sell-email" type="email" autoComplete="email" className={inputCls + bad("email")} value={form.email} onChange={set("email")} placeholder="you@business.com" />, "You'll sign in with this email.")}
              {field("phone", "Mobile number *", <input id="sell-phone" type="tel" inputMode="numeric" autoComplete="tel" className={inputCls + bad("phone")} value={form.phone} onChange={set("phone")} placeholder="98765 43210" />)}
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {field(
                "password",
                "Password *",
                <div className="relative">
                  <input id="sell-password" type={showPassword ? "text" : "password"} autoComplete="new-password" className={inputCls + " pr-16" + bad("password")} value={form.password} onChange={set("password")} placeholder="At least 6 characters" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-[12px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer">
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>,
              )}
              {field("confirmPassword", "Confirm password *", <input id="sell-confirmPassword" type={showPassword ? "text" : "password"} autoComplete="new-password" className={inputCls + bad("confirmPassword")} value={form.confirmPassword} onChange={set("confirmPassword")} placeholder="Type it again" />)}
            </div>
          </section>

          <section className="p-5 sm:p-7 space-y-4 border-t border-slate-100">
            <h2 className="text-[15px] font-bold text-navy-900">2. Business details</h2>
            {field("shopName", "Shop / business name *", <input id="sell-shopName" autoComplete="organization" className={inputCls + bad("shopName")} value={form.shopName} onChange={set("shopName")} placeholder="Sharma Mobile Store" />, "Customers will see this name.")}
            <div className="grid sm:grid-cols-2 gap-4">
              {field(
                "businessType",
                "Business type *",
                <select id="sell-businessType" className={inputCls + bad("businessType")} value={form.businessType} onChange={set("businessType")}>
                  <option value="">Choose…</option>
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>,
              )}
              {field(
                "businessCategory",
                "What do you sell? *",
                <>
                  <input id="sell-businessCategory" list="sell-category-list" className={inputCls + bad("businessCategory")} value={form.businessCategory} onChange={set("businessCategory")} placeholder="e.g. Mobile accessories" />
                  <datalist id="sell-category-list">
                    {CATEGORY_SUGGESTIONS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </>,
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {field("gstin", "GSTIN (if registered)", <input id="sell-gstin" maxLength={15} className={inputCls + " uppercase" + bad("gstin")} value={form.gstin} onChange={set("gstin")} placeholder="09ABCDE1234F1Z5" />)}
              {field("pan", "PAN (optional)", <input id="sell-pan" maxLength={10} className={inputCls + " uppercase" + bad("pan")} value={form.pan} onChange={set("pan")} placeholder="ABCDE1234F" />)}
            </div>
            {field(
              "description",
              "About your business (optional)",
              <textarea id="sell-description" rows={3} maxLength={500} className={inputCls + " h-auto py-2.5 resize-y"} value={form.description} onChange={set("description")} placeholder="Brands you stock, years in business, delivery area…" />,
            )}
          </section>

          <section className="p-5 sm:p-7 space-y-4 border-t border-slate-100">
            <h2 className="text-[15px] font-bold text-navy-900">3. Shop address</h2>
            {field("address", "Shop address *", <input id="sell-address" autoComplete="street-address" className={inputCls + bad("address")} value={form.address} onChange={set("address")} placeholder="Shop no., building, market / street" />)}
            <div className="grid sm:grid-cols-3 gap-4">
              {field("city", "City *", <input id="sell-city" autoComplete="address-level2" className={inputCls + bad("city")} value={form.city} onChange={set("city")} placeholder="Lucknow" />)}
              {field(
                "state",
                "State *",
                <select id="sell-state" className={inputCls + bad("state")} value={form.state} onChange={set("state")}>
                  <option value="">Choose…</option>
                  {STATES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>,
              )}
              {field("pincode", "PIN code *", <input id="sell-pincode" inputMode="numeric" maxLength={6} autoComplete="postal-code" className={inputCls + bad("pincode")} value={form.pincode} onChange={set("pincode")} placeholder="226001" />)}
            </div>
          </section>

          <div className="p-5 sm:p-7 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl space-y-4">
            <label className="flex items-start gap-2.5 text-[13px] text-slate-600 cursor-pointer">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 w-4 h-4 accent-emerald-700" />
              <span>I confirm these details are correct and I am authorised to register this business on NSYU.</span>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-[#047857] hover:bg-[#065f46] disabled:opacity-50 text-white font-semibold rounded-xl text-[15px] transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Submitting…
                </>
              ) : (
                "Submit for approval"
              )}
            </button>
            <p className="text-center text-[12px] text-slate-500">
              You can sign in right away. Selling tools unlock once your shop is approved.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

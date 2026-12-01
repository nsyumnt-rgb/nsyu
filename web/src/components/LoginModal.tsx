import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { login as loginApi } from "../api/auth";
import { loginCustomerWithPasswordApi, requestOtpApi, verifyOtpApi, portalApi } from "../api/portal";
import { useAuthStore } from "../store/authStore";
import { usePortalStore } from "../store/portalStore";
import { apiErrorMessage } from "../api/client";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "customer" | "staff";
  onSuccess?: () => void;
}

export default function LoginModal({
  isOpen,
  onClose,
  initialTab = "customer",
  onSuccess,
}: LoginModalProps) {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const setActiveShop = useAuthStore((s) => s.setActiveShop);
  const setCustomerSession = usePortalStore((s) => s.setCustomerSession);

  const [activeTab, setActiveTab] = useState<"customer" | "staff">(initialTab);
  const [customerMode, setCustomerMode] = useState<"password" | "otp" | "register">("password");

  // Form Fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // OTP Fields
  const [otpCode, setOtpCode] = useState("");
  const [otpStep, setOtpStep] = useState<"request" | "verify">("request");
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);

  // Registration Fields
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regShowPassword, setRegShowPassword] = useState(false);
  const [regAddress, setRegAddress] = useState("");

  // Sync initial tab when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setError(null);
      setSuccessMsg(null);
      setIdentifier("");
      setPassword("");
      setOtpCode("");
      setOtpStep("request");
      setCustomerMode("password");
      setRegName("");
      setRegPhone("");
      setRegEmail("");
      setRegPassword("");
      setRegAddress("");
    }
  }, [isOpen, initialTab]);

  // OTP Countdown
  useEffect(() => {
    let timer: any;
    if (otpCooldown > 0) {
      timer = setInterval(() => setOtpCooldown((c) => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [otpCooldown]);

  // Handle ESC key to close
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // -------------------------------------------------------------
  // 1. Owner / Staff Login Handler
  // -------------------------------------------------------------
  async function handleStaffSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await loginApi(identifier.trim(), password);
      const data = res.data.data;
      if (data) {
        setSession(data.accessToken, data.refreshToken, data.accountType);
        if ((data as any).shop) {
          setActiveShop((data as any).shop);
        }
        onClose();
        // Owners and staff always go to their dashboard. onSuccess is the
        // customer follow-up (cart sync) and would leave them on the shop page.
        if (data.accountType === "super_admin" || (data as any).isSuperAdmin) {
          navigate("/admin");
        } else {
          navigate("/app");
        }
      }
    } catch (err: any) {
      setError(apiErrorMessage(err, "Login failed. Check your credentials."));
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------
  // 2. Customer Password Login Handler
  // -------------------------------------------------------------
  async function handleCustomerPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError("Please enter your mobile number/email and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await loginCustomerWithPasswordApi(identifier.trim(), password);
      const data = (res as any)?.data || res;
      const { accessToken, refreshToken, customer } = data;
      setCustomerSession(accessToken, refreshToken, customer);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setError(apiErrorMessage(err, "Invalid credentials. Try OTP login if you forgot password."));
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------
  // 3. Customer OTP Request Handler
  // -------------------------------------------------------------
  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanId = identifier.trim().toLowerCase();
    if (!cleanId || !cleanId.includes("@")) {
      setError("Please enter your registered email address for 6-digit OTP verification.");
      return;
    }

    setLoading(true);
    try {
      const res = await requestOtpApi(cleanId);
      setMaskedEmail(res.maskedEmail || cleanId);
      setOtpStep("verify");
      setOtpCooldown(60);
      setSuccessMsg("✓ 6-digit OTP code sent to your email.");
    } catch (err: any) {
      if (err.response?.status === 404) {
        setError("Account not found. Click 'Create Account' below to register.");
      } else {
        setError(apiErrorMessage(err, "Failed to send OTP code."));
      }
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------
  // 4. Customer OTP Verify Handler
  // -------------------------------------------------------------
  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!otpCode || otpCode.trim().length !== 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setLoading(true);
    try {
      const res = await verifyOtpApi(identifier.trim(), otpCode.trim());
      const data = (res as any)?.data || res;
      const { accessToken, refreshToken, customer } = data;
      setCustomerSession(accessToken, refreshToken, customer);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setError(apiErrorMessage(err, "Invalid or expired OTP code."));
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------
  // 5. Customer Registration Handler
  // -------------------------------------------------------------
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!regName.trim() || !regPhone.trim()) {
      setError("Full name and mobile number are required.");
      return;
    }
    if (regPassword && regPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      const res = await portalApi.post("/customer-portal/auth/register", {
        name: regName.trim(),
        phone: regPhone.trim(),
        email: regEmail.trim() || undefined,
        password: regPassword || undefined,
        address: regAddress.trim() || undefined,
      });

      const data = res.data?.data || res.data;
      if (data?.accessToken && data?.customer) {
        setCustomerSession(data.accessToken, data.refreshToken, data.customer);
        onClose();
        if (onSuccess) onSuccess();
        return;
      }

      // If registered with email and no password, trigger OTP flow
      if (regEmail.trim()) {
        await requestOtpApi(regEmail.trim().toLowerCase());
        setSuccessMsg("✓ Account created! A 6-digit OTP has been sent to your email.");
        setIdentifier(regEmail.trim());
        setCustomerMode("otp");
        setOtpStep("verify");
        setOtpCooldown(60);
      } else {
        setSuccessMsg("✓ Account created! Please sign in with your mobile number.");
        setIdentifier(regPhone.trim());
        setCustomerMode("password");
      }
    } catch (err: any) {
      const msg = apiErrorMessage(err, "Registration failed.");
      if (msg.toLowerCase().includes("already exists")) {
        setError(msg);
        setIdentifier(regPhone.trim());
        setTimeout(() => setCustomerMode("password"), 1500);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  const isStaff = activeTab === "staff";

  function switchTab(tab: "customer" | "staff") {
    setActiveTab(tab);
    setCustomerMode("password");
    setOtpStep("request");
    setPassword("");
    setShowPassword(false);
    setError(null);
    setSuccessMsg(null);
  }

  function switchCustomerMode(mode: "password" | "otp" | "register") {
    setCustomerMode(mode);
    setError(null);
    setSuccessMsg(null);
  }

  const title = isStaff
    ? "Shop owner & staff"
    : customerMode === "register"
      ? "Create your account"
      : "Welcome back";
  const subtitle = isStaff
    ? "Sign in to manage your shop, billing and inventory."
    : customerMode === "register"
      ? "Join NSYU to shop from local stores near you."
      : "Sign in to track orders, save favourites and check out faster.";

  const labelCls = "block text-[13px] font-semibold text-slate-700 mb-1.5";
  const inputCls =
    "w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 outline-none transition disabled:bg-slate-50 disabled:text-slate-500";
  const btnCls =
    "w-full h-11 bg-[#047857] hover:bg-[#065f46] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl text-sm transition shadow-sm flex items-center justify-center gap-2 cursor-pointer";
  const linkCls = "font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer";

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto animate-fade-in">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative min-h-full flex items-center justify-center p-4 sm:p-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-title"
          className="relative w-full max-w-[420px] bg-white rounded-2xl shadow-pop border border-slate-200 overflow-hidden animate-scale-in"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          <div className="px-6 sm:px-8 pt-8 pb-6">
            {/* Header */}
            <div className="text-center mb-6">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#047857] text-white flex items-center justify-center shadow-sm">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <span
                className={`mt-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  isStaff ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {isStaff ? <IconStore className="w-3.5 h-3.5" /> : <IconUser className="w-3.5 h-3.5" />}
                {isStaff ? "Business account" : "Customer account"}
              </span>
              <h2 id="login-title" className="mt-2 text-xl font-bold text-navy-900 tracking-tight">
                {title}
              </h2>
              <p className="mt-1 text-[13px] text-slate-500 leading-relaxed">{subtitle}</p>
            </div>

            {/* Alerts */}
            {error && (
              <div role="alert" className="mb-4 px-3.5 py-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[13px] font-medium flex items-start gap-2">
                <svg className="w-4 h-4 mt-0.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v4M12 16h.01" />
                </svg>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div role="status" className="mb-4 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-[13px] font-medium">
                {successMsg}
              </div>
            )}

            {/* ===================== OWNER / STAFF ===================== */}
            {isStaff && (
              <form onSubmit={handleStaffSubmit} className="space-y-4">
                <div>
                  <label htmlFor="staff-id" className={labelCls}>Email address</label>
                  <div className="relative">
                    <IconMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="staff-id"
                      type="text"
                      required
                      autoFocus
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="owner@business.com"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="staff-pass" className="text-[13px] font-semibold text-slate-700">Password</label>
                    <a href="#/login" onClick={onClose} className={`text-[12px] ${linkCls}`}>
                      Forgot password?
                    </a>
                  </div>
                  <PasswordInput
                    id="staff-pass"
                    value={password}
                    onChange={setPassword}
                    show={showPassword}
                    onToggle={() => setShowPassword(!showPassword)}
                    placeholder="Enter your password"
                    className={inputCls}
                  />
                </div>

                <button type="submit" disabled={loading} className={btnCls}>
                  {loading ? <><Spinner /> Signing in…</> : "Sign in to dashboard"}
                </button>

                <p className="text-center text-[13px] text-slate-500">
                  New shop on NSYU?{" "}
                  <a href="#/register" onClick={onClose} className={linkCls}>
                    Register your shop
                  </a>
                </p>
              </form>
            )}

            {/* ===================== CUSTOMER ===================== */}
            {!isStaff && (
              <div>
                {customerMode !== "register" && (
                  <div className="grid grid-cols-2 p-1 mb-5 bg-slate-100 rounded-xl text-[13px] font-semibold" role="tablist">
                    {(["password", "otp"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="tab"
                        aria-selected={customerMode === m}
                        onClick={() => switchCustomerMode(m)}
                        className={`h-9 rounded-lg transition cursor-pointer ${
                          customerMode === m ? "bg-white text-navy-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {m === "password" ? "Password" : "Email OTP"}
                      </button>
                    ))}
                  </div>
                )}

                {/* Password sign in */}
                {customerMode === "password" && (
                  <form onSubmit={handleCustomerPasswordSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="cust-id" className={labelCls}>Mobile number or email</label>
                      <div className="relative">
                        <IconUser className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          id="cust-id"
                          type="text"
                          required
                          autoFocus
                          autoComplete="username"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="98765 43210 or you@example.com"
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="cust-pass" className="text-[13px] font-semibold text-slate-700">Password</label>
                        <button type="button" onClick={() => switchCustomerMode("otp")} className={`text-[12px] ${linkCls}`}>
                          Forgot password?
                        </button>
                      </div>
                      <PasswordInput
                        id="cust-pass"
                        value={password}
                        onChange={setPassword}
                        show={showPassword}
                        onToggle={() => setShowPassword(!showPassword)}
                        placeholder="Enter your password"
                        className={inputCls}
                      />
                    </div>

                    <button type="submit" disabled={loading} className={btnCls}>
                      {loading ? <><Spinner /> Signing in…</> : "Sign in"}
                    </button>
                  </form>
                )}

                {/* Email OTP sign in */}
                {customerMode === "otp" && (
                  <form onSubmit={otpStep === "request" ? handleRequestOtp : handleVerifyOtp} className="space-y-4">
                    <div>
                      <label htmlFor="otp-email" className={labelCls}>Registered email</label>
                      <div className="relative">
                        <IconMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          id="otp-email"
                          type="email"
                          required
                          autoFocus={otpStep === "request"}
                          disabled={otpStep === "verify"}
                          autoComplete="email"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="you@example.com"
                          className={inputCls}
                        />
                      </div>
                      {otpStep === "request" && (
                        <p className="mt-1.5 text-[12px] text-slate-500">We'll email you a 6-digit code to sign in.</p>
                      )}
                    </div>

                    {otpStep === "verify" && (
                      <div>
                        <label htmlFor="otp-code" className={labelCls}>
                          Code sent to {maskedEmail || "your email"}
                        </label>
                        <input
                          id="otp-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          autoFocus
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                          placeholder="••••••"
                          className="w-full h-12 text-center text-xl font-mono tracking-[0.5em] bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 outline-none transition font-semibold"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading || (otpStep === "verify" && otpCode.length !== 6)}
                      className={btnCls}
                    >
                      {loading ? (
                        <><Spinner /> Please wait…</>
                      ) : otpStep === "request" ? (
                        "Send code"
                      ) : (
                        "Verify and sign in"
                      )}
                    </button>

                    {otpStep === "verify" && (
                      <div className="flex items-center justify-between text-[13px]">
                        <button type="button" onClick={() => setOtpStep("request")} className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer">
                          ← Change email
                        </button>
                        <button
                          type="button"
                          disabled={otpCooldown > 0}
                          onClick={handleRequestOtp}
                          className="font-semibold text-emerald-700 hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer disabled:cursor-default"
                        >
                          {otpCooldown > 0 ? `Resend in ${otpCooldown}s` : "Resend code"}
                        </button>
                      </div>
                    )}
                  </form>
                )}

                {customerMode !== "register" && (
                  <p className="mt-5 text-center text-[13px] text-slate-500">
                    New to NSYU?{" "}
                    <button type="button" onClick={() => switchCustomerMode("register")} className={linkCls}>
                      Create an account
                    </button>
                  </p>
                )}

                {/* Register */}
                {customerMode === "register" && (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label htmlFor="reg-name" className={labelCls}>Full name *</label>
                        <div className="relative">
                          <IconUser className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input id="reg-name" type="text" required autoFocus autoComplete="name" value={regName}
                            onChange={(e) => setRegName(e.target.value)} placeholder="Rahul Sharma" className={inputCls} />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="reg-phone" className={labelCls}>Mobile number *</label>
                        <div className="relative">
                          <IconPhone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input id="reg-phone" type="tel" required autoComplete="tel" value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)} placeholder="9876543210" className={inputCls} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-email" className={labelCls}>
                        Email <span className="font-normal text-slate-400">(for invoices and OTP)</span>
                      </label>
                      <div className="relative">
                        <IconMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input id="reg-email" type="email" autoComplete="email" value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)} placeholder="you@example.com" className={inputCls} />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-pass" className={labelCls}>Password *</label>
                      <PasswordInput
                        id="reg-pass"
                        value={regPassword}
                        onChange={setRegPassword}
                        show={regShowPassword}
                        onToggle={() => setRegShowPassword(!regShowPassword)}
                        placeholder="At least 6 characters"
                        className={inputCls}
                        minLength={6}
                        autoComplete="new-password"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-address" className={labelCls}>
                        Delivery address <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <div className="relative">
                        <IconPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input id="reg-address" type="text" autoComplete="street-address" value={regAddress}
                          onChange={(e) => setRegAddress(e.target.value)} placeholder="House / flat, landmark, city" className={inputCls} />
                      </div>
                    </div>

                    <button type="submit" disabled={loading} className={`${btnCls} mt-1`}>
                      {loading ? <><Spinner /> Creating account…</> : "Create account"}
                    </button>

                    <p className="text-center text-[13px] text-slate-500">
                      Already have an account?{" "}
                      <button type="button" onClick={() => switchCustomerMode("password")} className={linkCls}>
                        Sign in
                      </button>
                    </p>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Switch between customer and owner sign-in */}
          <div className="px-6 sm:px-8 py-4 bg-slate-50 border-t border-slate-100 text-center text-[13px] text-slate-600">
            {isStaff ? "Shopping as a customer?" : "Own or work at a shop?"}{" "}
            <button
              type="button"
              disabled={loading}
              onClick={() => switchTab(isStaff ? "customer" : "staff")}
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline disabled:opacity-50 cursor-pointer"
            >
              {isStaff ? "Login as customer" : "Login as owner"}
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />;
}

function PasswordInput({
  id,
  value,
  onChange,
  show,
  onToggle,
  placeholder,
  className,
  minLength,
  autoComplete = "current-password",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  placeholder: string;
  className: string;
  minLength?: number;
  autoComplete?: string;
}) {
  return (
    <div className="relative">
      <IconLock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
      <input
        id={id}
        type={show ? "text" : "password"}
        required
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${className} pr-16`}
      />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-[12px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

type IconProps = { className?: string };
const iconBase = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function IconUser({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}
function IconMail({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </svg>
  );
}
function IconLock({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
function IconPhone({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </svg>
  );
}
function IconPin({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
function IconStore({ className }: IconProps) {
  return (
    <svg className={className} {...iconBase}>
      <path d="M3 9l1.5-5h15L21 9" />
      <path d="M4 9v11h16V9" />
      <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { login as loginApi } from "../api/auth";
import {
  apiErrorMessage,
  getApiBaseUrl,
  setApiBaseUrl,
  DEFAULT_CLOUD_API_URL,
  DEFAULT_LOCAL_API_URL,
} from "../api/client";
import {
  loginCustomerWithPasswordApi,
  requestOtpApi,
  verifyOtpApi,
  forgotPasswordApi,
  resetPasswordApi,
  portalApi,
} from "../api/portal";
import { useAuthStore } from "../store/authStore";
import { usePortalStore } from "../store/portalStore";
import AuthShell from "../components/AuthShell";

const GITHUB_APK_RAW_URL =
  "https://github.com/nsyumnt-rgb/nsyu/raw/main/App/downloads/nsyu-business-release.apk";
const LOCAL_APK_URL = "./downloads/nsyu-business-release.apk";

const CUSTOMER_TABS = [
  { k: "password", label: "Password" },
  { k: "otp", label: "Email OTP" },
  { k: "register", label: "New Customer? Register" },
] as const;

type CustomerMode = (typeof CUSTOMER_TABS)[number]["k"];

const OTP_RESEND_SECONDS = 30;

export default function Login() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Tab & Redirect Params
  const tabParam = searchParams.get("tab");
  const nextParam = searchParams.get("next") || "";
  const initialIdentifier =
    searchParams.get("identifier") || searchParams.get("phone") || searchParams.get("email") || "";

  const setSession = useAuthStore((s) => s.setSession);
  const setActiveShop = useAuthStore((s) => s.setActiveShop);
  const setCustomerSession = usePortalStore((s) => s.setCustomerSession);

  // Tab State: "staff" | "customer"
  const [activeTab, setActiveTab] = useState<"staff" | "customer">(
    tabParam === "staff" || tabParam === "owner" ? "staff" : "customer"
  );
  // Customer Login Mode: "password" | "otp"
  const [customerMode, setCustomerMode] = useState<CustomerMode>(tabParam === "register" ? "register" : "password");

  // Form Inputs
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Customer OTP Modal State
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);

  // Customer Forgot & Reset Password Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<"request" | "reset">("request");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  // Create Account / Registration Modal State
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  // Backend / Supabase Connection Dialog State
  const [apiUrl, setApiUrl] = useState(getApiBaseUrl());
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline" | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  // APK Download States
  const [isDownloadingApk, setIsDownloadingApk] = useState(false);
  const [apkSuccessModal, setApkSuccessModal] = useState<{
    isAndroid: boolean;
    filename: string;
    url: string;
  } | null>(null);
  const [apkErrorModal, setApkErrorModal] = useState<{ reason: string } | null>(null);

  // Safe redirect helper
  const resolveCustomerRedirect = () => {
    if (nextParam && !nextParam.startsWith("//")) return nextParam;
    return "/portal/home";
  };

  const resolveStaffRedirect = (data: any) => {
    if (nextParam && !nextParam.startsWith("//")) return nextParam;
    if (data.accountType === "super_admin" || (data as any).isSuperAdmin) {
      return "/admin";
    }
    return "/app";
  };

  // Cooldown countdown
  useEffect(() => {
    let timer: any;
    if (otpCooldown > 0) {
      timer = setInterval(() => setOtpCooldown((c) => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [otpCooldown]);

  // Update default inputs when switching tabs
  const handleTabChange = (tab: "staff" | "customer") => {
    setActiveTab(tab);
    setError(null);
    setSuccessMsg(null);
    setIdentifier("");
    setPassword("");
    setOtpSent(false);
    setOtpCode("");
    setOtpError(null);
    const params = new URLSearchParams(searchParams);
    params.set("tab", tab);
    setSearchParams(params, { replace: true });
  };

  const handleCustomerModeChange = (mode: CustomerMode) => {
    setCustomerMode(mode);
    setError(null);
    setSuccessMsg(null);
    setRegError(null);
    setRegSuccess(null);
    setOtpError(null);
    if (mode !== "otp") {
      setOtpSent(false);
      setOtpCode("");
    }
  };

  const checkHealth = async (testUrl?: string) => {
    const target = (testUrl || apiUrl).trim().replace(/\/$/, "");
    setApiStatus("checking");
    setStatusMsg("Checking connection…");
    try {
      const healthEndpoint = target.endsWith("/api") ? `${target}/health` : `${target}/api/health`;
      const res = await fetch(healthEndpoint, { method: "GET" });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        setApiStatus("online");
        setStatusMsg(json?.database ? `Online · database ${json.database}` : "Online");
      } else {
        setApiStatus("offline");
        setStatusMsg(`Server returned status ${res.status}`);
      }
    } catch {
      setApiStatus("offline");
      setStatusMsg("Unable to reach the server");
    }
  };

  useEffect(() => {
    checkHealth(apiUrl);
  }, []);

  const handleSaveApiUrl = (newUrl: string) => {
    setApiBaseUrl(newUrl);
    setApiUrl(newUrl);
    checkHealth(newUrl);
  };

  // Main Login Form Submission
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError(
        activeTab === "customer"
          ? "Please enter your registered mobile number or email address."
          : "Please enter your email or username."
      );
      return;
    }

    // ─────────────────────────────────────────────────────────────
    // STAFF / OWNER LOGIN FLOW
    // ─────────────────────────────────────────────────────────────
    if (activeTab === "staff") {
      if (!password) {
        setError("Please enter your password.");
        return;
      }

      setLoading(true);
      try {
        const res = await loginApi(cleanId, password);
        const data = res.data.data!;
        setSession(data.accessToken, data.refreshToken, data.accountType);

        if ((data as any).shop) {
          setActiveShop((data as any).shop);
        }

        navigate(resolveStaffRedirect(data));
      } catch (err: any) {
        const baseErr = apiErrorMessage(err, "Invalid email or password. Please try again.");
        if (err.message && err.message.toLowerCase().includes("network error")) {
          if (apiUrl.includes("localhost") || apiUrl.includes("127.0.0.1")) {
            setError(
              `Cannot reach the local server at ${apiUrl}. Switch to the cloud server in Server settings.`
            );
          } else {
            setError("The server is waking up — this can take 30–40 seconds. Please try again shortly.");
          }
          setShowApiModal(true);
        } else {
          setError(baseErr);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // ─────────────────────────────────────────────────────────────
    // CUSTOMER LOGIN FLOW
    // ─────────────────────────────────────────────────────────────
    // 1. Password Mode
    if (customerMode === "password") {
      if (!password) {
        setError("Please enter your customer account password.");
        return;
      }

      setLoading(true);
      try {
        const res = await loginCustomerWithPasswordApi(cleanId, password);
        const { accessToken, refreshToken, customer } = res.data;
        setCustomerSession(accessToken, refreshToken, customer);
        window.dispatchEvent(new Event("market-cart-changed"));
        navigate(resolveCustomerRedirect(), { replace: true });
      } catch (err: any) {
        const msg = err.response?.data?.message || err.message || "Invalid credentials. Please try again.";
        setError(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    // 2. OTP Mode
    if (!cleanId.includes("@")) {
      setError("Customer OTP login requires your registered email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await requestOtpApi(cleanId);
      setMaskedEmail(res.maskedEmail || null);
      setOtpCode("");
      setOtpSent(true);
      setOtpCooldown(OTP_RESEND_SECONDS);
      setOtpError(null);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Failed to find customer account.";
      if (err.response?.status === 404) {
        setError("Account not found. Click 'Create an account' below to register.");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // Customer OTP Verification
  async function handleVerifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (otpLoading) return;
    setOtpError(null);
    if (!otpCode || otpCode.trim().length !== 6) {
      setOtpError("Please enter the 6-digit code sent to your registered email.");
      return;
    }

    setOtpLoading(true);
    try {
      const res = await verifyOtpApi(identifier.trim(), otpCode.trim());
      const { accessToken, refreshToken, customer } = res.data;
      setCustomerSession(accessToken, refreshToken, customer);
      window.dispatchEvent(new Event("market-cart-changed"));
      navigate(resolveCustomerRedirect(), { replace: true });
    } catch (err: any) {
      setOtpError(err.response?.data?.message || "Invalid or expired OTP. Please try again.");
      setOtpCode("");
    } finally {
      setOtpLoading(false);
    }
  }

  // Auto-verify as soon as all 6 digits are entered
  const lastAutoVerified = useRef("");
  useEffect(() => {
    if (otpSent && otpCode.length === 6 && otpCode !== lastAutoVerified.current) {
      lastAutoVerified.current = otpCode;
      handleVerifyOtp();
    }
    if (otpCode.length < 6) lastAutoVerified.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpCode, otpSent]);

  function handleResendOtp() {
    if (otpCooldown > 0 || loading) return;
    setOtpError(null);
    handleSubmit({ preventDefault() {} } as React.FormEvent);
  }

  // Customer Registration Submission
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);

    if (!regName.trim() || !regPhone.trim() || !regEmail.trim()) {
      setRegError("Full name, mobile number and email are required.");
      return;
    }

    setRegLoading(true);
    try {
      const res = await portalApi.post("/customer-portal/auth/register", {
        name: regName.trim(),
        phone: regPhone.trim(),
        email: regEmail.trim(),
        address: regAddress.trim() || undefined,
      });

      setRegSuccess(
        res.data?.message ||
          "Account registered successfully! A 6-digit verification code was sent to your email."
      );
      setIdentifier(regEmail.trim() || regPhone.trim());
      setTimeout(() => {
        setActiveTab("customer");
        setRegSuccess(null);
        setCustomerMode("otp");
        setOtpSent(true);
        setOtpCooldown(OTP_RESEND_SECONDS);
      }, 1200);
    } catch (err: any) {
      setRegError(
        err.response?.data?.message || "Registration failed. Please check your details and try again."
      );
    } finally {
      setRegLoading(false);
    }
  }

  // Customer Forgot & Reset Password Flow
  async function handleForgotRequest(e: React.FormEvent) {
    e.preventDefault();
    setForgotError(null);
    if (!forgotEmail.trim() || !forgotEmail.includes("@")) {
      setForgotError("Please enter your registered email address.");
      return;
    }

    setForgotLoading(true);
    try {
      await forgotPasswordApi(forgotEmail.trim());
      setForgotStep("reset");
    } catch (err: any) {
      setForgotError(
        err.response?.data?.message || "Could not find customer account with this email."
      );
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleForgotReset(e: React.FormEvent) {
    e.preventDefault();
    setForgotError(null);
    if (!forgotOtp.trim() || forgotOtp.trim().length !== 6) {
      setForgotError("Please enter the 6-digit verification code sent to your email.");
      return;
    }
    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      setForgotError("New password must be at least 6 characters.");
      return;
    }

    setForgotLoading(true);
    try {
      await resetPasswordApi(forgotEmail.trim(), forgotOtp.trim(), forgotNewPassword);
      setShowForgotModal(false);
      setForgotStep("request");
      setForgotOtp("");
      setForgotNewPassword("");
      setSuccessMsg("Password reset successfully! You can now log in with your new password.");
      setIdentifier(forgotEmail.trim());
      setPassword(forgotNewPassword);
    } catch (err: any) {
      setForgotError(err.response?.data?.message || "Invalid code or failed to reset password.");
    } finally {
      setForgotLoading(false);
    }
  }

  // APK Download Trigger
  async function handleDownloadApk() {
    if (isDownloadingApk) return;
    setIsDownloadingApk(true);

    const isAndroid = /Android/i.test(navigator.userAgent);
    let downloadUrl = LOCAL_APK_URL;

    try {
      try {
        const res = await fetch(LOCAL_APK_URL, { method: "HEAD" });
        if (!res.ok) downloadUrl = GITHUB_APK_RAW_URL;
      } catch {
        downloadUrl = GITHUB_APK_RAW_URL;
      }

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "NSYU-Business-Release.apk";
      link.setAttribute("target", "_blank");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setApkSuccessModal({
        isAndroid,
        filename: "NSYU-Business-Release.apk",
        url: downloadUrl,
      });
    } catch (err: any) {
      setApkErrorModal({
        reason:
          err?.message ||
          "Failed to download APK. Please check your connection or use the direct link.",
      });
    } finally {
      setIsDownloadingApk(false);
    }
  }

  const isCustomer = activeTab === "customer";
  const statusDot =
    apiStatus === "online"
      ? "bg-emerald-500"
      : apiStatus === "offline"
      ? "bg-rose-500"
      : "bg-amber-400 animate-pulse";
  const statusText =
    apiStatus === "online"
      ? "Server online"
      : apiStatus === "offline"
      ? "Server unreachable"
      : "Checking server…";

  return (
    <>
      <AuthShell
        variant={isCustomer ? "customer" : "owner"}
        extra={
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[12.5px] text-slate-500">
            <button
              type="button"
              id="supabase-status-pill"
              onClick={() => setShowApiModal(true)}
              className="inline-flex items-center gap-2 min-h-[36px] hover:text-navy-900 cursor-pointer"
              title="Server settings"
            >
              <span className={`w-2 h-2 rounded-full ${statusDot}`} />
              {statusText}
            </button>
            <span className="text-slate-300" aria-hidden>
              •
            </span>
            <button
              type="button"
              onClick={handleDownloadApk}
              disabled={isDownloadingApk}
              className="inline-flex items-center gap-1.5 min-h-[36px] hover:text-navy-900 disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              {isDownloadingApk ? "Preparing…" : "Get the Android app"}
            </button>
          </div>
        }
      >
        <div key={activeTab} className="animate-fade-up">
          {isCustomer ? (
            <>
              <h1 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.02em] leading-tight text-navy-900">
                NSYU Sign In
              </h1>
              <p className="mt-1.5 text-[14px] font-semibold text-brand-700">
                Shop Smart <span className="text-slate-300 mx-1" aria-hidden>•</span> Shop Better
              </p>

              {/* ── Customer tabs: Password / Email OTP / Register ── */}
              <div
                role="tablist"
                aria-label="Customer sign-in method"
                className="mt-6 grid grid-cols-3 border-b border-slate-200 text-[13px] font-semibold"
              >
                {CUSTOMER_TABS.map((t) => (
                  <button
                    key={t.k}
                    id={`customer-${t.k}-tab`}
                    type="button"
                    role="tab"
                    aria-selected={customerMode === t.k}
                    onClick={() => handleCustomerModeChange(t.k)}
                    className={`-mb-px min-h-[44px] px-1 pb-2 pt-1 border-b-2 leading-tight transition cursor-pointer ${
                      customerMode === t.k
                        ? "border-brand-600 text-brand-800"
                        : "border-transparent text-slate-500 hover:text-navy-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h1 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.02em] leading-tight text-navy-900">
                NSYU Business
              </h1>
              <p className="mt-1.5 text-[14px] text-slate-500">
                Store <span className="text-slate-300 mx-1" aria-hidden>•</span> Staff Portal
              </p>
            </>
          )}

          {/* Messages */}
          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[13px] text-rose-700"
            >
              <svg className="w-4 h-4 mt-0.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span className="leading-snug">{error}</span>
            </div>
          )}
          {successMsg && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[13px] text-emerald-800"
            >
              <span>✓</span>
              <span className="leading-snug">{successMsg}</span>
            </div>
          )}

          {isCustomer && customerMode === "register" ? (
            /* ── New customer registration ── */
            <form onSubmit={handleRegister} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5" noValidate>
              {regError && (
                <p role="alert" className="sm:col-span-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-700">
                  {regError}
                </p>
              )}
              {regSuccess && (
                <p role="status" className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800">
                  {regSuccess}
                </p>
              )}
              <RegField label="Full name" id="reg-name" className="sm:col-span-2" value={regName} onChange={setRegName} autoComplete="name" />
              <RegField label="Mobile number" id="reg-phone" type="tel" value={regPhone} onChange={setRegPhone} autoComplete="tel" inputMode="tel" />
              <RegField label="Email" id="reg-email" type="email" value={regEmail} onChange={setRegEmail} autoComplete="email" />
              <RegField
                label="Address (optional)"
                id="reg-address"
                className="sm:col-span-2"
                value={regAddress}
                onChange={setRegAddress}
                required={false}
                autoComplete="street-address"
              />
              <button
                type="submit"
                id="register-submit-btn"
                disabled={regLoading}
                className={`${PRIMARY} sm:col-span-2 mt-1 w-full h-11 text-[14.5px] cursor-pointer`}
              >
                {regLoading ? "Registering…" : "Register & Send Verification Code"}
              </button>
            </form>
          ) : isCustomer && customerMode === "otp" && otpSent ? (
            /* ── Email OTP: enter the 6-digit code ── */
            <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4" noValidate>
              <p className="text-[13.5px] text-slate-600 leading-relaxed">
                Enter the 6-digit code sent to{" "}
                <strong className="text-navy-900 break-all">{maskedEmail || identifier.trim() || "your email"}</strong>.
                Check your inbox or spam folder.
              </p>
              {otpError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-700 text-center">
                  {otpError}
                </p>
              )}
              <OtpBoxes value={otpCode} onChange={setOtpCode} disabled={otpLoading} />
              <button
                type="submit"
                id="otp-verify-btn"
                disabled={otpLoading || otpCode.length !== 6}
                className={`${PRIMARY} w-full h-11 text-[14.5px] cursor-pointer`}
              >
                {otpLoading && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {otpLoading ? "Verifying…" : "Verify & Sign In"}
              </button>
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode("");
                    setOtpError(null);
                  }}
                  className="min-h-[40px] font-semibold text-slate-500 hover:text-navy-900 cursor-pointer"
                >
                  Change email
                </button>
                <button
                  type="button"
                  id="otp-resend-btn"
                  disabled={otpCooldown > 0 || loading}
                  onClick={handleResendOtp}
                  className="min-h-[40px] font-semibold text-brand-700 hover:text-brand-800 disabled:text-slate-400 cursor-pointer tabular-nums"
                >
                  {loading ? "Sending…" : otpCooldown > 0 ? `Resend code in ${otpCooldown}s` : "Resend code"}
                </button>
              </div>
            </form>
          ) : (
            /* ── Password sign-in (customer or staff) / Email OTP request ── */
            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="identifier-input" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                  {isCustomer
                    ? customerMode === "otp"
                      ? "Registered Email Address"
                      : "Mobile Number or Email"
                    : "Email or Username"}
                </label>
                <input
                  id="identifier-input"
                  type={isCustomer && customerMode === "otp" ? "email" : "text"}
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete={isCustomer ? "username" : "email"}
                  placeholder={
                    isCustomer
                      ? customerMode === "otp"
                        ? "you@example.com"
                        : "90459 17913 or you@example.com"
                      : "you@business.com"
                  }
                  className={FIELD}
                />
              </div>

              {(!isCustomer || customerMode === "password") && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="password-input" className="text-[13px] font-semibold text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(true)}
                      className="text-[12.5px] font-semibold text-brand-700 hover:text-brand-800 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="password-input"
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${FIELD} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? (
                        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                id="login-submit-btn"
                disabled={loading}
                className={`${PRIMARY} w-full h-11 text-[14.5px] cursor-pointer`}
              >
                {loading && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {loading
                  ? isCustomer && customerMode === "otp"
                    ? "Sending code…"
                    : "Signing in…"
                  : isCustomer
                  ? customerMode === "otp"
                    ? "Send 6-Digit Login Code"
                    : "Sign In"
                  : "Sign In to Store Portal"}
              </button>
            </form>
          )}

          {/* ── Portal switcher ── */}
          {isCustomer ? (
            <div className="mt-8 pt-5 border-t border-slate-100 text-center text-[13px] text-slate-500">
              Are you a Store Owner or Staff?{" "}
              <button
                type="button"
                id="owner-staff-login-link"
                onClick={() => handleTabChange("staff")}
                className="font-semibold text-slate-700 hover:text-brand-700 underline-offset-4 hover:underline cursor-pointer"
              >
                Owner &amp; Staff Login →
              </button>
            </div>
          ) : (
            <>
              <div className="mt-6 text-center text-[13.5px] text-slate-500">
                New business?{" "}
                <Link to="/register" id="create-account-btn" className="font-bold text-brand-700 hover:text-brand-800">
                  Register your shop
                </Link>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-100 text-center">
                <button
                  type="button"
                  id="back-to-customer-link"
                  onClick={() => handleTabChange("customer")}
                  className="min-h-[40px] text-[13px] font-semibold text-slate-600 hover:text-brand-700 cursor-pointer"
                >
                  ← Back to Customer Login
                </button>
              </div>
            </>
          )}
        </div>
      </AuthShell>

      {/* ── Forgot Password Modal (Customer Reset & Staff Guidance) ── */}
      {showForgotModal && (
        <Modal
          onClose={() => {
            setShowForgotModal(false);
            setForgotStep("request");
            setForgotError(null);
          }}
          title="Forgot password?"
          subtitle={
            isCustomer
              ? "Reset your customer password via your registered email."
              : "Here's how to recover your staff or owner account."
          }
        >
          {isCustomer ? (
            forgotStep === "request" ? (
              <form onSubmit={handleForgotRequest} className="space-y-3.5">
                {forgotError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                    {forgotError}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Your Registered Email
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-xs text-gray-900 outline-none focus:border-brand-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className={`${PRIMARY} w-full h-11 text-xs cursor-pointer`}
                >
                  {forgotLoading ? "Sending OTP…" : "Send Reset Code"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotReset} className="space-y-3.5">
                {forgotError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                    {forgotError}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    placeholder="123456"
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-xs font-mono tracking-widest text-center text-gray-900 outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    New Password (min 6 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Enter new password"
                    value={forgotNewPassword}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-xs text-gray-900 outline-none focus:border-brand-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className={`${PRIMARY} w-full h-11 text-xs cursor-pointer`}
                >
                  {forgotLoading ? "Saving…" : "Set New Password"}
                </button>
              </form>
            )
          ) : (
            <div className="space-y-2.5 text-[13px] text-slate-600">
              <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3.5">
                <strong className="block text-navy-900">Staff Member</strong>
                Ask your shop owner or manager to reset your password from the Staff management screen.
              </div>
              <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3.5">
                <strong className="block text-navy-900">Shop Owner</strong>
                Contact NSYU Platform Admin to verify your store credentials and reset password.
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="btn-primary w-full h-11 mt-2 cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </Modal>
      )}

      {/* ── Server settings Modal ── */}
      {showApiModal && (
        <Modal
          onClose={() => setShowApiModal(false)}
          closeId="close-api-modal"
          title="Server settings"
          subtitle="Which NSYU server this app connects to."
        >
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3.5 py-3 text-[13px] min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusDot}`} />
            <span className="font-semibold text-navy-900 shrink-0">{statusText}</span>
            {statusMsg && apiStatus !== "checking" && (
              <span className="text-slate-500 truncate">· {statusMsg}</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { u: DEFAULT_CLOUD_API_URL, l: "Cloud" },
              { u: DEFAULT_LOCAL_API_URL, l: "This computer" },
            ].map((o) => (
              <button
                key={o.u}
                type="button"
                onClick={() => handleSaveApiUrl(o.u)}
                className={`min-h-[44px] rounded-xl text-[13px] font-semibold transition cursor-pointer ${
                  apiUrl === o.u
                    ? "bg-brand-50 text-brand-800 ring-2 ring-brand-500"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-slate-300"
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="api-url" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Server address
            </label>
            <div className="flex gap-2">
              <input
                id="api-url"
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="input h-11 font-mono text-[12.5px] min-w-0"
              />
              <button
                type="button"
                onClick={() => handleSaveApiUrl(apiUrl)}
                className="btn-primary h-11 shrink-0 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => checkHealth(apiUrl)}
              className="btn-secondary h-11 cursor-pointer"
            >
              Test connection
            </button>
            <button
              type="button"
              onClick={() => setShowApiModal(false)}
              className="btn-primary h-11 cursor-pointer"
            >
              Done
            </button>
          </div>
        </Modal>
      )}

      {/* ── APK Download Modals ── */}
      {apkSuccessModal && (
        <Modal
          onClose={() => setApkSuccessModal(null)}
          title="Download started"
          subtitle={apkSuccessModal.filename}
        >
          <p className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3.5 text-[13px] text-slate-600">
            {apkSuccessModal.isAndroid ? (
              <>
                If your browser warns you, tap <strong>Download anyway</strong>, then open the file to
                install.
              </>
            ) : (
              "Copy this file to an Android phone and open it there to install the app."
            )}
          </p>
          <button
            type="button"
            onClick={() => setApkSuccessModal(null)}
            className="btn-primary w-full h-11 cursor-pointer"
          >
            Done
          </button>
        </Modal>
      )}
      {apkErrorModal && (
        <Modal
          onClose={() => setApkErrorModal(null)}
          title="Download failed"
          subtitle={apkErrorModal.reason}
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setApkErrorModal(null);
                handleDownloadApk();
              }}
              className="btn-secondary h-11 cursor-pointer"
            >
              Try again
            </button>
            <a
              href={GITHUB_APK_RAW_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-primary h-11 text-center flex items-center justify-center cursor-pointer"
            >
              Direct link
            </a>
          </div>
        </Modal>
      )}
    </>
  );
}

const FIELD =
  "w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-[14.5px] text-navy-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 hover:bg-brand-700 active:scale-[0.99] disabled:opacity-50 disabled:active:scale-100 text-white font-semibold shadow-sm transition";

function Modal({
  title,
  subtitle,
  onClose,
  closeId,
  wide,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  closeId?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-950/50 backdrop-blur-[2px] animate-fadeIn"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${
          wide ? "sm:max-w-lg" : "sm:max-w-sm"
        } max-h-[92dvh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4`}
      >
        <button
          type="button"
          id={closeId}
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="pr-10">
          <h3 className="text-[18px] font-bold text-navy-900 tracking-tight">{title}</h3>
          {subtitle && <p className="mt-1 text-[13px] text-slate-500 break-words">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

function OtpBoxes({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  useEffect(() => {
    // Focus the first empty box when shown or cleared
    const idx = Math.min(value.length, 5);
    refs.current[idx]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value === ""]);

  const setAt = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join("").slice(0, 6));
  };

  const fill = (from: number, text: string) => {
    const clean = text.replace(/\D/g, "");
    if (!clean) return;
    const next = digits.slice();
    let i = from;
    for (const ch of clean) {
      if (i > 5) break;
      next[i++] = ch;
    }
    onChange(next.join(""));
    refs.current[Math.min(i, 5)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          id={`otp-box-${i}`}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          value={d}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, "");
            if (!raw) {
              setAt(i, "");
              return;
            }
            if (raw.length > 1) {
              fill(i, raw);
              return;
            }
            setAt(i, raw);
            if (i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) {
              e.preventDefault();
              setAt(i - 1, "");
              refs.current[i - 1]?.focus();
            } else if (e.key === "ArrowLeft" && i > 0) {
              refs.current[i - 1]?.focus();
            } else if (e.key === "ArrowRight" && i < 5) {
              refs.current[i + 1]?.focus();
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            fill(i, e.clipboardData.getData("text"));
          }}
          className="w-full min-w-0 h-12 sm:h-14 rounded-xl border border-slate-300 bg-white text-center text-xl sm:text-2xl font-semibold font-mono text-navy-900 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 disabled:opacity-60"
        />
      ))}
    </div>
  );
}

function RegField({
  label,
  id,
  value,
  onChange,
  className = "",
  inputClass = "",
  required = true,
  ...rest
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  inputClass?: string;
  required?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "className" | "id">) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[13px] font-semibold text-slate-700 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
        className={`w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-[14px] text-navy-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 ${inputClass}`}
      />
    </div>
  );
}

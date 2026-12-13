import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listCustomers, createCustomer, updateCustomer, updateCustomerPortalAccess } from "../api/customers";
import { apiErrorMessage } from "../api/client";
import { usePermission } from "../hooks/usePermission";
import RequireModule from "../components/RequireModule";
import type { Customer } from "../types";
import { Avatar, EmptyState, Icon, IconButton, Meter, Modal, Pagination, SearchInput, SuiteKpiCard } from "../components/ui";

/** The customer's ledger, inside the Customers page's Ledger tab. */
const ledgerUrl = (id: number) => `/app/customers?tab=ledger&customerId=${id}`;

/** Row click opens the ledger, unless the click was on a link or button inside the row. */
const fromControl = (e: React.MouseEvent) => Boolean((e.target as HTMLElement).closest("a,button,input,select,label"));

function CustomersInner() {
  const navigate = useNavigate();
  const { can } = usePermission();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [pillTab, setPillTab] = useState<"all" | "active" | "inactive" | "due" | "advance" | "settled">("all");
  const [dateWindow, setDateWindow] = useState<"all" | "7d" | "30d">("all");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    name: "",
    shopName: "",
    phone: "",
    email: "",
    address: "",
    openingBalance: "0",
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Owner-side reset of a customer's portal login password
  const [pwdCustomer, setPwdCustomer] = useState<Customer | null>(null);
  const [newPwd, setNewPwd] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdDone, setPwdDone] = useState(false);

  function openPasswordDialog(c: Customer) {
    setPwdCustomer(c);
    setNewPwd("");
    setShowNewPwd(false);
    setPwdError(null);
    setPwdDone(false);
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwdCustomer) return;
    if (newPwd.trim().length < 6) {
      setPwdError("Password must be at least 6 characters.");
      return;
    }
    setPwdSaving(true);
    setPwdError(null);
    try {
      await updateCustomer(pwdCustomer.id, { password: newPwd.trim() });
      try {
        await updateCustomerPortalAccess(pwdCustomer.id, true);
      } catch {
        /* account is created active by the password update; enabling is best-effort */
      }
      setPwdDone(true);
    } catch (err) {
      setPwdError(apiErrorMessage(err, "Could not update the login password"));
    } finally {
      setPwdSaving(false);
    }
  }

  function load() {
    setLoading(true);
    listCustomers({ search: search || undefined })
      .then((res) => setCustomers(res.data.data ?? []))
      .catch((err) => setError(apiErrorMessage(err, "Could not load customers")))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [search]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const name = form.name.trim();
    if (!name) {
      setError("Customer Name is required");
      return;
    }

    const cleanPhone = form.phone.replace(/\D/g, "");
    if (cleanPhone.length !== 10) {
      setError("Mobile Number must be exactly 10 digits");
      return;
    }

    const cleanEmail = form.email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid Email Address or leave it empty");
      return;
    }

    const address = form.address.trim();
    if (!address) {
      setError("Address is required");
      return;
    }

    const password = form.password.trim();
    if (!password || password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    const opBal = parseFloat(form.openingBalance) || 0;

    setSaving(true);
    try {
      await createCustomer({
        name,
        shopName: form.shopName.trim() || undefined,
        phone: cleanPhone,
        email: cleanEmail || undefined,
        address,
        openingBalance: opBal,
        password,
      });
      setForm({
        name: "",
        shopName: "",
        phone: "",
        email: "",
        address: "",
        openingBalance: "0",
        password: "",
      });
      setShowForm(false);
      load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not create customer"));
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePortal(id: number) {
    try {
      await updateCustomerPortalAccess(id, true);
      alert("Portal access enabled successfully! Customer can now log in using Email & Password or Phone + OTP.");
      load();
    } catch (err) {
      alert(apiErrorMessage(err, "Could not enable portal access"));
    }
  }

  const dueTotal = customers.reduce((acc, c) => acc + Math.max(0, Number(c.current_balance) || 0), 0);
  const advanceTotal = customers.reduce((acc, c) => acc + Math.max(0, -(Number(c.current_balance) || 0)), 0);
  const dueCount = customers.filter((c) => Number(c.current_balance) > 0).length;
  const advCount = customers.filter((c) => Number(c.current_balance) < 0).length;
  const settledCount = customers.filter((c) => (Number(c.current_balance) || 0) === 0).length;
  const activeCount = customers.filter((c) => c.status === "active").length;
  const inactiveCount = customers.length - activeCount;
  const maxDue = Math.max(1, ...customers.map((c) => Number(c.current_balance) || 0));

  const visible = customers.filter((c) => {
    const b = Number(c.current_balance) || 0;
    if (pillTab === "active" && c.status !== "active") return false;
    if (pillTab === "inactive" && c.status === "active") return false;
    if (pillTab === "due" && b <= 0) return false;
    if (pillTab === "advance" && b >= 0) return false;
    if (pillTab === "settled" && b !== 0) return false;
    if (dateWindow !== "all" && c.created_at) {
      const days = dateWindow === "7d" ? 7 : 30;
      if (new Date(c.created_at).getTime() < Date.now() - days * 86400000) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const curPage = Math.min(page, totalPages);
  const pageRows = visible.slice((curPage - 1) * pageSize, curPage * pageSize);

  const exportCustomersCsv = () => {
    const headers = ["Customer Code", "Customer Name", "Mobile", "Email", "Shop", "Balance", "Status"];
    const rows = visible.map((c) => [
      `CUS-${String(c.id).padStart(3, "0")}`,
      c.name || "",
      c.phone || "",
      c.email || "",
      c.shop_name || "",
      String(Number(c.current_balance || 0).toFixed(2)),
      c.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `customers_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#16314F] text-white flex items-center justify-center shadow-xs shrink-0">
            <Icon name="users" className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#0B1E36] tracking-tight leading-tight">
              Customers
            </h1>
            <p className="text-xs text-slate-500 font-medium truncate">
              Manage your customers and view their transaction history
            </p>
          </div>
        </div>
        {can("customers", "create") && (
          <button
            type="button"
            className="px-3.5 py-2 rounded-xl bg-[#0D8A58] hover:bg-[#0A7047] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
            onClick={() => { setError(null); setShowForm(true); }}
          >
            <Icon name="plus" className="w-3.5 h-3.5" /> Add Customer
          </button>
        )}
      </div>

      {/* 4 Executive Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <SuiteKpiCard
          tone="blue"
          icon="users"
          label="Total Customers"
          value={loading ? "—" : customers.length.toLocaleString("en-IN")}
          hint={<span className="text-emerald-700">{settledCount} settled</span>}
          loading={loading}
          onClick={() => { setPillTab("all"); setPage(1); }}
          active={pillTab === "all"}
        />
        <SuiteKpiCard
          tone="emerald"
          icon="checkCircle"
          label="Active Customers"
          value={loading ? "—" : activeCount.toLocaleString("en-IN")}
          hint={<span className="text-slate-500">{inactiveCount} inactive</span>}
          loading={loading}
          onClick={() => { setPillTab(pillTab === "active" ? "all" : "active"); setPage(1); }}
          active={pillTab === "active"}
        />
        <SuiteKpiCard
          tone="violet"
          icon="rupee"
          label="Advances Held"
          value={loading ? "—" : inr0(advanceTotal)}
          hint={<span className="text-emerald-700">{advCount} paid ahead</span>}
          loading={loading}
          onClick={() => { setPillTab(pillTab === "advance" ? "all" : "advance"); setPage(1); }}
          active={pillTab === "advance"}
        />
        <SuiteKpiCard
          tone="amber"
          icon="wallet"
          label="Outstanding Due"
          value={loading ? "—" : inr0(dueTotal)}
          hint={<span className="text-rose-600">{dueCount} with dues</span>}
          loading={loading}
          onClick={() => { setPillTab(pillTab === "due" ? "all" : "due"); setPage(1); }}
          active={pillTab === "due"}
        />
      </div>

      {/* Pill Filter Row + Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `All (${customers.length})`],
              ["active", `Active (${activeCount})`],
              ["inactive", `Inactive (${inactiveCount})`],
              ["due", `With Dues (${dueCount})`],
              ["advance", `Advance (${advCount})`],
              ["settled", `Settled (${settledCount})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => { setPillTab(k); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                pillTab === k
                  ? "bg-[#0D7A50] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <select
          value={dateWindow}
          onChange={(e) => { setDateWindow(e.target.value as any); setPage(1); }}
          className="input h-8 w-auto py-1 pr-7 text-xs font-semibold text-slate-700 bg-white"
          aria-label="Date range"
        >
          <option value="all">All Time</option>
          <option value="30d">Last 30 Days</option>
          <option value="7d">Last 7 Days</option>
        </select>
      </div>

      <section className="card overflow-hidden border border-slate-200/90 shadow-2xs">
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-center gap-2 bg-white">
          <div className="flex-1 min-w-[220px]">
            <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search customer by name, mobile, or email…" />
          </div>
          <button
            type="button"
            onClick={() => { setSearch(""); setPillTab("all"); setDateWindow("all"); setPage(1); }}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600 flex items-center gap-1 cursor-pointer"
          >
            <Icon name="refresh" className="w-3.5 h-3.5" /> Reset
          </button>
          <button
            type="button"
            onClick={load}
            className="h-8 px-3 rounded-lg bg-[#0D6E48] hover:bg-[#09593A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Icon name="filter" className="w-3.5 h-3.5" /> Apply
          </button>
          <button
            type="button"
            onClick={exportCustomersCsv}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
          >
            <Icon name="download" className="w-3.5 h-3.5" /> Export
          </button>
        </div>

        {error && !showForm && (
          <div className="m-4 flex items-center gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[12.5px] text-rose-700">
            <Icon name="alert" className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {loading ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-slate-100" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 rounded bg-slate-100 w-1/3" />
                  <div className="h-2.5 rounded bg-slate-100 w-1/5" />
                </div>
                <div className="w-20 h-3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          customers.length === 0 && !search ? (
            <EmptyState
              icon="users"
              tone="brand"
              title="No customers yet"
              text="Add your first customer to start billing on credit and tracking dues."
              action={can("customers", "create") && <button type="button" onClick={() => setShowForm(true)} className="btn-primary btn-sm"><Icon name="plus" className="w-3.5 h-3.5" /> Add Customer</button>}
            />
          ) : (
            <EmptyState icon="search" title="No customers match" text="Try a different name, phone number or filter." />
          )
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table>
                <thead>
                  <tr className="bg-slate-50/90">
                    <th className="w-9 !pr-1">
                      <input
                        type="checkbox"
                        checked={pageRows.length > 0 && pageRows.every((c) => selectedIds.includes(c.id))}
                        onChange={() => {
                          if (pageRows.every((c) => selectedIds.includes(c.id))) {
                            setSelectedIds((p) => p.filter((id) => !pageRows.some((c) => c.id === id)));
                          } else {
                            setSelectedIds((p) => Array.from(new Set([...p, ...pageRows.map((c) => c.id)])));
                          }
                        }}
                        aria-label="Select all customers"
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                    </th>
                    <th>Customer Name</th>
                    <th>Customer Code</th>
                    <th>Mobile</th>
                    <th>Email</th>
                    <th>Type / Portal</th>
                    <th>Balance / Due</th>
                    <th>Status</th>
                    <th className="!text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((c) => {
                    const bal = Number(c.current_balance) || 0;
                    const code = `CUS-${String(c.id).padStart(3, "0")}`;
                    const menuOpen = openMenuId === c.id;
                    return (
                      <tr key={c.id} className="cursor-pointer hover:bg-slate-50/70" title="Open ledger" onClick={(e) => !fromControl(e) && navigate(ledgerUrl(c.id))}>
                        <td className="w-9 !pr-1">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(c.id)}
                            onChange={() => setSelectedIds((p) => (p.includes(c.id) ? p.filter((id) => id !== c.id) : [...p, c.id]))}
                            aria-label={`Select ${c.name}`}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td>
                          <Link to={ledgerUrl(c.id)} className="block truncate max-w-[200px] text-[13px] font-bold text-[#0B1E36] hover:text-emerald-700">
                            {c.name}
                          </Link>
                          <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{c.shop_name || "Individual"}</div>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-mono text-[11px] font-bold text-slate-700">
                            {code}
                          </span>
                        </td>
                        <td className="text-xs font-medium text-slate-700 tabular whitespace-nowrap">{c.phone || "—"}</td>
                        <td className="text-xs text-slate-500 truncate max-w-[180px]">{c.email || "—"}</td>
                        <td className="whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                              c.shop_name
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-sky-50 text-sky-700 border-sky-200"
                            }`}>
                              • {c.shop_name ? "Business" : "Regular"}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleTogglePortal(c.id)}
                              className="px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100 text-[10.5px] font-bold cursor-pointer"
                              title="Enable Customer Portal login"
                            >
                              Portal
                            </button>
                          </div>
                        </td>
                        <td>
                          <BalanceCell bal={bal} max={maxDue} />
                        </td>
                        <td className="whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold capitalize ${
                            c.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${c.status === "active" ? "bg-emerald-500" : "bg-rose-500"}`} />
                            {c.status}
                          </span>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="relative inline-flex items-center gap-1">
                            <Link
                              to={`/app/customers/${c.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16314F] hover:bg-[#0D2138] text-white text-[11px] font-bold transition shadow-2xs"
                            >
                              <Icon name="eye" className="w-3.5 h-3.5" /> View
                            </Link>
                            <button
                              type="button"
                              onClick={() => setOpenMenuId(menuOpen ? null : c.id)}
                              aria-label="More customer actions"
                              className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              •••
                            </button>
                            {menuOpen && (
                              <div className="absolute right-0 top-8 z-30 w-44 bg-white border border-slate-200 rounded-xl shadow-lg p-1 text-left">
                                <Link
                                  to={ledgerUrl(c.id)}
                                  onClick={() => setOpenMenuId(null)}
                                  className="block px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  Open Ledger
                                </Link>
                                {can("customers", "edit") && (
                                  <Link
                                    to={`/app/customers/${c.id}?edit=1`}
                                    onClick={() => setOpenMenuId(null)}
                                    className="block px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Edit Profile
                                  </Link>
                                )}
                                {can("customers", "edit") && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openPasswordDialog(c);
                                    }}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    Set Portal Password
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="md:hidden divide-y divide-slate-100">
              {pageRows.map((c) => {
                const bal = Number(c.current_balance) || 0;
                return (
                  <li key={c.id} className="px-4 py-4 cursor-pointer active:bg-slate-50" onClick={(e) => !fromControl(e) && navigate(ledgerUrl(c.id))}>
                    <div className="flex items-center gap-3">
                      <Avatar name={c.name} />
                      <div className="min-w-0 flex-1">
                        <Link to={ledgerUrl(c.id)} className="text-[14px] font-semibold text-navy-900 truncate block">{c.name}</Link>
                        <div className="text-[12px] text-slate-500 truncate">{c.phone}{c.shop_name ? ` · ${c.shop_name}` : ""}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`text-[14px] font-bold tabular ${bal > 0 ? "text-rose-600" : bal < 0 ? "text-emerald-600" : "text-slate-500"}`}>{inr2(Math.abs(bal))}</div>
                        <div className="text-[11px] text-slate-400">{bal > 0 ? "Due" : bal < 0 ? "Advance" : "Settled"}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 mt-3">
                      <span className={`capitalize ${c.status === "active" ? "badge-active" : "badge-inactive"}`}>{c.status}</span>
                      <button type="button" onClick={() => handleTogglePortal(c.id)} className="badge-brand">Portal</button>
                      <div className="flex-1" />
                      {can("customers", "edit") && <IconButton title="Set portal password" icon="sliders" onClick={() => openPasswordDialog(c)} />}
                      <IconButton title="View profile" icon="eye" to={`/app/customers/${c.id}`} />
                      {can("customers", "edit") && <IconButton title="Edit profile" icon="edit" to={`/app/customers/${c.id}?edit=1`} />}
                      <Link to={ledgerUrl(c.id)} className="btn-soft btn-sm">Ledger</Link>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Pagination
              page={curPage}
              pages={totalPages}
              total={visible.length}
              pageSize={pageSize}
              onPage={(p) => setPage(Math.min(totalPages, Math.max(1, p)))}
              noun="customers"
              left={
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="input w-auto py-1 pr-7 text-[12px]"
                  aria-label="Rows per page"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              }
            />
          </>
        )}
      </section>

      {/* New customer */}
      {showForm && (
        <Modal
          icon="users"
          title="New customer"
          subtitle="They can sign in to the Customer Portal with their mobile/email and password."
          onClose={() => setShowForm(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="submit" form="new-customer-form" disabled={saving} className="btn-primary">{saving ? "Saving…" : "Save customer"}</button>
            </>
          }
        >
          <form id="new-customer-form" onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Customer name *</label>
              <input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Rahul Sharma" autoFocus />
            </div>
            <div>
              <label className="label">Mobile number * <span className="font-normal text-slate-400">(10 digits)</span></label>
              <input required type="tel" maxLength={10} className="input tabular" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })} placeholder="9876543210" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Shop name <span className="font-normal text-slate-400">(optional — the customer's business)</span></label>
              <input className="input" maxLength={150} value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} placeholder="e.g. Sharma Mobile Store" />
            </div>
            <div>
              <label className="label">Email <span className="font-normal text-slate-400">(optional)</span></label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="customer@example.com" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Address *</label>
              <input required className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="e.g. Shop 4, Sector 12, Noida" />
            </div>
            <div>
              <label className="label">Opening balance (₹) <span className="font-normal text-slate-400">+ due, − advance</span></label>
              <input type="number" step="any" className="input tabular" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} placeholder="0.00" />
            </div>
            <div>
              <label className="label">Portal password * <span className="font-normal text-slate-400">(min 6)</span></label>
              <div className="relative">
                <input required type={showPassword ? "text" : "password"} minLength={6} className="input pr-14" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Login password" />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-slate-500 hover:text-slate-800">
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            {error && (
              <p className="sm:col-span-2 flex items-center gap-1.5 text-[12.5px] text-rose-600"><Icon name="alert" className="w-3.5 h-3.5" /> {error}</p>
            )}
          </form>
        </Modal>
      )}

      {/* Portal password */}
      {pwdCustomer && (
        <Modal
          size="sm"
          icon="sliders"
          title="Customer portal login"
          subtitle={`${pwdCustomer.name} · ${pwdCustomer.email || pwdCustomer.phone}`}
          onClose={() => setPwdCustomer(null)}
          footer={
            pwdDone ? (
              <button type="button" onClick={() => setPwdCustomer(null)} className="btn-primary">Done</button>
            ) : (
              <>
                <button type="button" onClick={() => setPwdCustomer(null)} className="btn-secondary">Cancel</button>
                <button type="submit" form="portal-pwd-form" disabled={pwdSaving} className="btn-primary">{pwdSaving ? "Saving…" : "Save password"}</button>
              </>
            )
          }
        >
          {pwdDone ? (
            <div className="flex gap-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 p-4 text-[13px] text-emerald-800">
              <Icon name="checkCircle" className="w-5 h-5 shrink-0" />
              <span>
                Password updated. The customer can now sign in to the Customer Portal with
                <span className="font-semibold"> {pwdCustomer.email || pwdCustomer.phone}</span> and the new password.
              </span>
            </div>
          ) : (
            <form id="portal-pwd-form" onSubmit={handleSetPassword} className="space-y-3">
              <div>
                <label className="label">New password (min 6 characters)</label>
                <div className="relative">
                  <input type={showNewPwd ? "text" : "password"} minLength={6} required autoFocus className="input pr-14" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="Enter a new login password" />
                  <button type="button" onClick={() => setShowNewPwd((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-slate-500 hover:text-slate-800">
                    {showNewPwd ? "Hide" : "Show"}
                  </button>
                </div>
                <p className="text-[11.5px] text-slate-500 mt-1.5">Creates the portal account if it doesn&apos;t exist yet, and enables access.</p>
              </div>
              {pwdError && (
                <p className="flex items-center gap-1.5 text-[12.5px] text-rose-600"><Icon name="alert" className="w-3.5 h-3.5" /> {pwdError}</p>
              )}
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}

const inr0 = (n: number) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const inr2 = (n: number) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function BalanceCell({ bal, max }: { bal: number; max: number }) {
  return (
    <div className="w-[130px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-[14px] font-bold tabular ${bal > 0 ? "text-rose-600" : bal < 0 ? "text-emerald-600" : "text-slate-400"}`}>{inr2(Math.abs(bal))}</span>
        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{bal > 0 ? "Due" : bal < 0 ? "Adv." : "Nil"}</span>
      </div>
      {bal > 0 && <Meter value={bal} max={max} tone="rose" className="mt-1" />}
    </div>
  );
}


export default function Customers() {
  return (
    <RequireModule module="customers">
      <CustomersInner />
    </RequireModule>
  );
}

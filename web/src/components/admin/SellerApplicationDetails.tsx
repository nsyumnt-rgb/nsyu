/**
 * Details a seller filled in on "Sell on NSYU", shown to the super admin
 * while approving or rejecting the shop.
 */
export default function SellerApplicationDetails({ settings }: { settings?: any }) {
  const app = settings?.seller_application;
  if (!app) {
    return (
      <p className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-500">
        No extra application details (registered before the full form, or created by an admin).
      </p>
    );
  }
  const rows: Array<[string, string]> = [
    ["Business type", app.business_type],
    ["Sells", app.business_category],
    ["GSTIN", app.gstin],
    ["PAN", app.pan],
    ["Address", app.address],
    ["City", app.city],
    ["State", app.state],
    ["PIN code", app.pincode],
    [
      "Applied on",
      app.submitted_at
        ? new Date(app.submitted_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
        : "",
    ],
  ].filter(([, v]) => v) as Array<[string, string]>;

  return (
    <div className="rounded-xl border border-slate-200/70 overflow-hidden text-xs">
      <div className="px-3 py-2 bg-slate-50 font-bold text-slate-700 border-b border-slate-200/70">Seller application</div>
      <dl className="divide-y divide-slate-100">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 px-3 py-1.5">
            <dt className="text-slate-500 shrink-0">{k}</dt>
            <dd className={`font-medium text-navy-900 text-right break-words ${k === "GSTIN" || k === "PAN" ? "font-mono" : ""}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {app.description && (
        <div className="px-3 py-2 border-t border-slate-100">
          <div className="text-slate-500 mb-0.5">About the business</div>
          <p className="text-navy-900 whitespace-pre-line">{app.description}</p>
        </div>
      )}
    </div>
  );
}

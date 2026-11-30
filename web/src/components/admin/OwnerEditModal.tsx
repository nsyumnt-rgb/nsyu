import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAdminOwnerShops, updateAdminOwner, apiError } from "../../api/adminPlatform";
import { Field, Modal, Notice, Pill } from "./AdminUi";

/** Edit an owner's name, email and phone, and see every shop they run. */
export default function OwnerEditModal({
  owner,
  onClose,
  onSaved,
}: {
  owner: { id: number; name: string; email: string; phone?: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(owner.name || "");
  const [email, setEmail] = useState(owner.email || "");
  const [phone, setPhone] = useState(owner.phone || "");
  const [shops, setShops] = useState<{ id: number; name: string; code: string; status: string }[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminOwnerShops(owner.id)
      .then((r) => setShops(r.data.data || []))
      .catch(() => setShops([]));
  }, [owner.id]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await updateAdminOwner(owner.id, { name: name.trim(), email: email.trim(), phone: phone.trim() });
      onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Owner: ${owner.name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        {error && <Notice kind="error">{error}</Notice>}
        <Field label="Name">
          <input className="input h-10 text-sm w-full" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={150} />
        </Field>
        <Field label="Email" hint="Used to sign in">
          <input className="input h-10 text-sm w-full" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Phone (optional)">
          <input className="input h-10 text-sm w-full" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary btn-sm text-xs" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>

      <div className="mt-5 pt-4 border-t border-border">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Shops</h4>
        {shops === null ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : shops.length === 0 ? (
          <p className="text-sm text-slate-400">This owner has no shops yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shops.map((s) => (
              <li key={s.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800">{s.name}</span>
                  <span className="ml-2 font-mono text-[11px] text-slate-400">{s.code}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Pill value={s.status} />
                  <Link to={`/admin/support?tab=viewer&shopId=${s.id}`} className="text-xs font-bold text-brand-700 hover:underline" onClick={onClose}>
                    View data
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

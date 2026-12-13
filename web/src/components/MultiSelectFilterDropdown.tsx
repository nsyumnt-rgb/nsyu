import { useEffect, useMemo, useRef, useState } from "react";

export interface MultiSelectOption {
  value: string;
  label: string;
  count?: number;
}

interface MultiSelectFilterDropdownProps {
  label: string;
  placeholder?: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  tone?: "sky" | "emerald";
}

export function MultiSelectFilterDropdown({
  label,
  placeholder = "Search…",
  options,
  selected,
  onChange,
  tone = "sky",
}: MultiSelectFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const selectedSet = useMemo(
    () => new Set(selected.map((s) => s.toLowerCase())),
    [selected]
  );

  const toggleValue = (val: string) => {
    const lower = val.toLowerCase();
    if (selectedSet.has(lower)) {
      onChange(selected.filter((s) => s.toLowerCase() !== lower));
    } else {
      onChange([...selected, val]);
    }
  };

  const activeCls =
    tone === "emerald"
      ? "border-emerald-400 bg-emerald-50 text-emerald-950"
      : "border-sky-400 bg-sky-50 text-sky-950";
  const badgeCls =
    tone === "emerald"
      ? "bg-emerald-700 text-white"
      : "bg-sky-700 text-white";

  return (
    <div ref={containerRef} className="relative flex-1 lg:flex-none">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`input h-9 px-2.5 pr-7 text-xs font-semibold flex items-center justify-between gap-1.5 w-full lg:min-w-[145px] lg:max-w-[190px] cursor-pointer transition ${
          selected.length > 0 ? activeCls : "text-slate-700"
        }`}
      >
        <span className="truncate">
          {selected.length === 0
            ? `All ${label}`
            : selected.length === 1
            ? selected[0]
            : `${selected.length} ${label}`}
        </span>
        {selected.length > 0 && (
          <span
            className={`px-1.5 py-px rounded-full text-[10px] font-bold shrink-0 ${badgeCls}`}
          >
            {selected.length}
          </span>
        )}
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
          className="w-3.5 h-3.5 text-slate-400 absolute right-2 pointer-events-none"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 top-10 z-40 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              autoFocus
              className="input h-7 px-2 text-xs flex-1"
            />
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="px-2 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center justify-between px-1 text-[10.5px] text-slate-500">
            <span>{filteredOptions.length} option(s)</span>
            <button
              type="button"
              onClick={() => {
                const allVals = Array.from(
                  new Set([
                    ...selected,
                    ...filteredOptions.map((o) => o.value),
                  ])
                );
                onChange(allVals);
              }}
              className="font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Select all shown
            </button>
          </div>

          <ul className="max-h-52 overflow-y-auto divide-y divide-slate-50 text-xs">
            {filteredOptions.length === 0 ? (
              <li className="py-3 text-center text-slate-400">No matches</li>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedSet.has(opt.value.toLowerCase());
                return (
                  <li key={opt.value}>
                    <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer">
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleValue(opt.value)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                        />
                        <span className="font-medium text-slate-800 truncate">{opt.label}</span>
                      </span>
                      {opt.count !== undefined && (
                        <span className="text-[10.5px] font-semibold text-slate-400 tabular shrink-0">
                          {opt.count}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

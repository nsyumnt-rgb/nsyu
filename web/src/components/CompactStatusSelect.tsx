import React from "react";

export interface CompactStatusOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface CompactStatusSelectProps {
  value: string;
  displayLabel: string;
  toneClass: string;
  options: CompactStatusOption[];
  disabled?: boolean;
  ariaLabel: string;
  prefixSymbol?: string;
  onChange: (value: string) => void;
}

/**
 * Renders a snug pill fitted strictly to the active status text, with an
 * invisible full-bounds native <select> overlay so long option names never
 * inflate the table column width.
 */
export const CompactStatusSelect: React.FC<CompactStatusSelectProps> = ({
  value,
  displayLabel,
  toneClass,
  options,
  disabled = false,
  ariaLabel,
  prefixSymbol,
  onChange,
}) => {
  return (
    <div
      className={`relative inline-flex items-center rounded-full border pl-2 pr-4 py-[2px] text-[11px] font-bold leading-tight whitespace-nowrap select-none transition ${
        disabled ? "opacity-60" : "hover:brightness-95"
      } ${toneClass}`}
    >
      {prefixSymbol ? (
        <span className="mr-1 text-[10px] leading-none">{prefixSymbol}</span>
      ) : (
        <span className="w-1.5 h-1.5 rounded-full bg-current opacity-85 mr-1.5 shrink-0" />
      )}
      <span className="truncate max-w-[118px]">{displayLabel}</span>
      <svg
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
        className="w-3 h-3 opacity-70 absolute right-1 pointer-events-none"
      >
        <path
          fillRule="evenodd"
          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
          clipRule="evenodd"
        />
      </svg>
      <select
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed text-slate-900 bg-white"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};

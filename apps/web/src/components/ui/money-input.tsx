"use client";

import { useId } from "react";

type Props = {
  label: string;
  value: number | "";
  onChange: (value: number | "") => void;
  hideLabel?: boolean;
  placeholder?: string;
  allowNegative?: boolean;
  className?: string;
  /** Unité affichée dans le champ, € par défaut. */
  unit?: string;
};

/** Champ de montant, en euros ou dans une autre unité. */
export function MoneyInput({ label, value, onChange, hideLabel, placeholder, allowNegative, className = "", unit = "€" }: Props) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-[13px] text-muted"}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="any"
          min={allowNegative ? undefined : 0}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          className="cf-input pr-10 text-right"
        />
        <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">
          {unit}
        </span>
      </div>
    </div>
  );
}

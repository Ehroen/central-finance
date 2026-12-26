"use client";

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
};

/** Groupe de boutons en verre, un seul actif à la fois. */
export function Segmented<T extends string>({ label, options, value, onChange, size = "md" }: Props<T>) {
  return (
    <div role="group" aria-label={label} className={`glass-segment ${size === "sm" ? "[&_button]:px-3 [&_button]:py-1.5 [&_button]:text-[13px]" : ""}`}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

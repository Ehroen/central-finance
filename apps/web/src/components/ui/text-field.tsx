type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & { label: string; hint?: string; onChange: (value: string) => void };

/** Champ de texte avec son libellé. */
export function TextField({ label, hint, onChange, ...input }: Props) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] text-muted">{label}</span>
      <input {...input} onChange={(e) => onChange(e.target.value)} className="cf-input" />
      {hint ? <span className="text-[13px] text-muted">{hint}</span> : null}
    </label>
  );
}

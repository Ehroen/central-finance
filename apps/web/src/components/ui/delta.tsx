import { formatSignedEuro, formatSignedPercent } from "@cf/domain/format";

type Props = {
  value: number;
  kind?: "euro" | "percent";
  suffix?: string;
  className?: string;
};

/** Variation colorée : vert quand ça monte, rouge quand ça baisse. */
export function Delta({ value, kind = "euro", suffix, className = "" }: Props) {
  const color = value > 0 ? "text-gain" : value < 0 ? "text-loss" : "text-muted";
  const text = kind === "euro" ? formatSignedEuro(value) : formatSignedPercent(value);
  return (
    <span className={`${color} font-semibold ${className}`}>
      {text}
      {suffix ? ` ${suffix}` : null}
    </span>
  );
}

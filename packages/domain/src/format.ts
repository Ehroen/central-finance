const euro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const pct = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const MINUS = "−";

export function formatEuro(value: number): string {
  return euro.format(value).replace("-", MINUS);
}

/** Montant signé : +8 420 € ou −1 200 €. */
export function formatSignedEuro(value: number): string {
  const body = euro.format(Math.abs(value));
  if (value > 0) return `+${body}`;
  if (value < 0) return `${MINUS}${body}`;
  return body;
}

/** Pourcentage signé à partir d'un ratio : 0,0087 → +0,9 %. */
export function formatSignedPercent(ratio: number): string {
  const body = pct.format(Math.abs(ratio));
  if (ratio > 0) return `+${body}`;
  if (ratio < 0) return `${MINUS}${body}`;
  return body;
}

const precisePct = new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 });

/** Taux d'un livret : 1,7 % ou 1,75 %. */
export function formatRate(rate: number): string {
  return precisePct.format(rate);
}

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Date complète : 1er août 2026. */
export function formatDay(isoDate: string): string {
  return day.format(new Date(isoDate)).replace(/^1 /, "1er ");
}

const monthShort = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

export function formatMonthShort(isoDate: string): string {
  return monthShort.format(new Date(isoDate));
}

export function formatMonthLong(isoDate: string): string {
  return monthLong.format(new Date(isoDate));
}

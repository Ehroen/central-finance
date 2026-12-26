"use client";

import { REGULATED_KINDS, REGULATED_LABELS } from "@cf/domain/advice";
import { formatEuro, formatRate } from "@cf/domain/format";
import { accountsFor, balanceAt, latestMonth } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";

/** Plafond de versements du PEA (hors PEA-PME). */
const PEA_CEILING = 150000;

type Gauge = { id: string; label: string; detail: string; value: number; ceiling: number; note?: string; open: boolean };

/** Jauges de remplissage des enveloppes plafonnées d'un membre : Livret A, LDDS, LEP, PEA. */
export function EnvelopeGauges({ memberId }: { memberId: string }) {
  const { data, advice } = useStore();
  const month = latestMonth(data);
  const member = data.members.find((m) => m.id === memberId);
  const own = accountsFor(data, memberId);
  const gauges: Gauge[] = [];

  for (const kind of REGULATED_KINDS) {
    const r = { label: REGULATED_LABELS[kind], ...advice.current.rates[kind] };
    const accounts = own.filter((a) => a.regulated === kind);
    for (const a of accounts) {
      gauges.push({ id: a.id, label: r.label, detail: `${a.institution} · ${formatRate(r.rate)}`, value: Math.max(0, balanceAt(a, month)), ceiling: r.ceiling, open: true });
    }
    // Enveloppes pas encore ouvertes : Livret A et LDDS pour tous, LEP seulement si le revenu laisse penser qu'il y a droit.
    const eligible = kind !== "lep" || (member?.monthlyIncome ?? Infinity) <= advice.rules.lepMaxIncome;
    if (accounts.length === 0 && eligible) {
      gauges.push({ id: `pas-${kind}`, label: r.label, detail: `Non ouvert · ${formatRate(r.rate)}`, value: 0, ceiling: r.ceiling, open: false });
    }
  }
  for (const a of own.filter((x) => x.category === "bourse" && x.name.toUpperCase().includes("PEA"))) {
    gauges.push({ id: a.id, label: "PEA", detail: a.institution, value: Math.max(0, balanceAt(a, month)), ceiling: PEA_CEILING, note: "plafond de versements, estimé sur le solde", open: true });
  }

  const room = gauges.filter((g) => g.label !== "PEA").reduce((s, g) => s + Math.max(0, g.ceiling - g.value), 0);

  return (
    <section aria-labelledby="jauges" className="cf-card flex flex-col gap-5 p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="jauges" className="font-serif text-[21px]">
          Enveloppes et plafonds
        </h2>
        <span className="text-sm text-muted">
          Encore <span className="font-semibold text-ink">{formatEuro(room)}</span> de place sur les livrets réglementés
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {gauges.map((g) => (
          <li key={g.id} className={`cf-tile flex flex-col items-center gap-2 p-4 text-center ${g.open ? "" : "opacity-70"}`}>
            <Ring ratio={g.value / g.ceiling} open={g.open} label={g.label} />
            <span className="font-semibold">{g.label}</span>
            <span className="text-[13px] text-muted">{g.detail}</span>
            {g.open ? (
              <span className="text-[13px]">
                {formatEuro(Math.round(g.value))} <span className="text-muted">/ {formatEuro(g.ceiling)}</span>
              </span>
            ) : (
              <span className="text-[13px] text-gain">{formatEuro(g.ceiling)} possibles</span>
            )}
            {g.open ? (
              <span className={`text-[13px] ${g.value >= g.ceiling ? "text-gain" : "text-muted"}`}>
                {g.value >= g.ceiling ? "Plein" : `Reste ${formatEuro(Math.round(g.ceiling - g.value))}`}
              </span>
            ) : null}
            {g.note ? <span className="text-[12px] leading-snug text-muted">{g.note}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Ring({ ratio, open, label }: { ratio: number; open: boolean; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, ratio));
  const full = clamped >= 1;
  const pct = Math.round(clamped * 100);
  return (
    <div className="relative size-24" role="img" aria-label={open ? `${label} rempli à ${pct} %` : `${label} non ouvert`}>
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <defs>
          <linearGradient id={`g-${label}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0E1E3A" />
            <stop offset="100%" stopColor="#2A4A7F" />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r={r} fill="none" stroke="#EEF0F3" strokeWidth="8" strokeDasharray={open ? undefined : "3 5"} />
        {open && clamped > 0 ? (
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke={full ? "#C9A962" : `url(#g-${label})`}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${c * clamped} ${c}`}
          />
        ) : null}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-lg font-bold">{open ? `${pct} %` : "—"}</span>
    </div>
  );
}

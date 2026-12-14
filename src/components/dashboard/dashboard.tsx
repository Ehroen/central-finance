"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CATEGORY_LABELS, MEMBERS, MONTHS } from "@/lib/demo-data";
import { formatEuro, formatMonthLong } from "@/lib/format";
import { insights } from "@/lib/insights";
import { byCategory, memberLines, netWorthSeries, totals, type Scope } from "@/lib/portfolio";
import { Delta } from "@/components/ui/delta";
import { Segmented } from "@/components/ui/segmented";
import { EvolutionChart } from "./evolution-chart";

type Period = "3" | "6" | "12";
const PERIODS: { value: Period; label: string }[] = [
  { value: "3", label: "3M" },
  { value: "6", label: "6M" },
  { value: "12", label: "1A" },
];

const SCOPES = [{ value: "foyer", label: "Foyer" }, ...MEMBERS.map((m) => ({ value: m.id, label: m.name }))];

export function Dashboard() {
  const [scopeKey, setScopeKey] = useState("foyer");
  const [period, setPeriod] = useState<Period>("12");
  const scope: Scope = scopeKey === "foyer" ? null : scopeKey;
  const scopeName = scope === null ? "du foyer" : `de ${MEMBERS.find((m) => m.id === scope)?.name}`;

  const t = useMemo(() => totals(scope), [scope]);
  const series = useMemo(() => netWorthSeries(scope).slice(-(Number(period) + 1)), [scope, period]);
  const categories = useMemo(() => byCategory(scope), [scope]);
  const pistes = useMemo(() => insights(scope).slice(0, 3), [scope]);
  const members = useMemo(() => memberLines(), []);
  const periodDelta = series[series.length - 1].value - series[0].value;
  const lastMonth = formatMonthLong(MONTHS[MONTHS.length - 1]);

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="text-[15px] text-muted">Patrimoine net {scopeName}</span>
        <h1 className="text-6xl font-bold leading-none tracking-[-0.045em] sm:text-8xl">{formatEuro(t.net)}</h1>
        <p className="text-lg font-medium">
          <Delta value={t.monthDelta} suffix="ce mois" />
          <span className="text-white/50"> · </span>
          <Delta value={t.yearDelta} suffix="sur un an" />
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          <Link href="/saisir" className="glass-pill px-7 py-3.5 text-base font-semibold">
            Saisir {lastMonth.split(" ")[0]}
          </Link>
          <Segmented label="Périmètre" options={SCOPES} value={scopeKey} onChange={setScopeKey} />
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <section aria-labelledby="evo" className="glass-panel flex min-w-0 flex-col gap-3 p-7 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="evo" className="text-[17px] font-semibold">Évolution</h2>
              <Delta value={periodDelta} suffix="sur la période" className="text-sm" />
            </div>
            <Segmented label="Période" options={PERIODS} value={period} onChange={setPeriod} size="sm" />
          </div>
          <EvolutionChart data={series} />
        </section>

        <section aria-labelledby="pistes" className="glass-panel flex flex-col gap-3 p-7">
          <h2 id="pistes" className="text-[17px] font-semibold">Pistes du mois</h2>
          {pistes.length === 0 ? (
            <p className="text-sm text-muted">Rien à signaler ce mois-ci.</p>
          ) : (
            pistes.map((p) => (
              <div key={p.id} className="glass-tile flex flex-col gap-1 p-3.5">
                <span className="text-sm font-semibold">{p.title}</span>
                <span className="text-[13px] leading-relaxed text-muted">
                  {p.detail}
                  {p.yearlyGain ? (
                    <>
                      {" "}
                      <Delta value={p.yearlyGain} suffix="par an" />
                    </>
                  ) : null}
                </span>
              </div>
            ))
          )}
          <p className="mt-auto text-xs text-white/50">Pistes informatives, pas des conseils en investissement.</p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section aria-labelledby="cat" className="glass-panel flex flex-col gap-3 p-7 text-sm">
          <h2 id="cat" className="mb-1 text-[17px] font-semibold">Par catégorie</h2>
          {categories.map((c) => (
            <div
              key={c.category}
              className={`flex items-baseline justify-between gap-3 ${c.category === "credit" ? "mt-1 border-t border-white/10 pt-3" : ""}`}
            >
              <span className={c.category === "credit" ? "text-muted" : ""}>{CATEGORY_LABELS[c.category]}</span>
              <span className="flex items-baseline gap-3">
                <span className={`font-semibold ${c.value < 0 ? "text-loss" : ""}`}>{formatEuro(c.value)}</span>
                <Delta value={c.delta} className="w-20 text-right text-xs" />
              </span>
            </div>
          ))}
        </section>

        {scope === null ? (
          <section aria-labelledby="membres" className="glass-panel flex min-w-0 flex-col gap-3.5 p-7 lg:col-span-2">
            <h2 id="membres" className="text-[17px] font-semibold">Membres</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setScopeKey(m.id)}
                  className="glass-tile flex cursor-pointer flex-col gap-1 p-3.5 text-left transition-colors hover:bg-white/10"
                >
                  <span className="text-[13px] text-muted">{m.name}</span>
                  <span className="text-xl font-semibold">{formatEuro(m.net)}</span>
                  <Delta value={m.monthRatio} kind="percent" suffix="ce mois" className="text-[13px]" />
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section aria-labelledby="bilan" className="glass-panel flex min-w-0 flex-col gap-3.5 p-7 lg:col-span-2">
            <h2 id="bilan" className="text-[17px] font-semibold">Bilan {scopeName}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="glass-tile flex flex-col gap-1 p-3.5">
                <span className="text-[13px] text-muted">Actifs</span>
                <span className="text-xl font-semibold">{formatEuro(t.assets)}</span>
              </div>
              <div className="glass-tile flex flex-col gap-1 p-3.5">
                <span className="text-[13px] text-muted">Crédits</span>
                <span className={`text-xl font-semibold ${t.debts < 0 ? "text-loss" : ""}`}>{formatEuro(t.debts)}</span>
              </div>
              <button type="button" onClick={() => setScopeKey("foyer")} className="glass-tile flex cursor-pointer flex-col justify-center gap-1 p-3.5 text-left hover:bg-white/10">
                <span className="text-[13px] text-muted">Revenir à</span>
                <span className="text-xl font-semibold">Tout le foyer</span>
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

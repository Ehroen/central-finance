"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { insights } from "@cf/domain/insights";
import { byCategory, latestMonth, memberLines, netWorthSeries, totals } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import { CATEGORY_LABELS } from "@cf/domain/types";
import { Delta } from "@/components/ui/delta";
import { ScopePicker } from "@/components/ui/scope-picker";
import { Segmented } from "@/components/ui/segmented";
import { Goals } from "@/components/objectifs/goals";
import { cashflow, budgetAmounts } from "@cf/domain/budget";
import { BUDGET_CATEGORIES } from "@cf/domain/types";
import { EnvelopeGauges } from "./envelope-gauges";
import { EvolutionChart } from "./evolution-chart";

type Period = "3" | "6" | "12";
const PERIODS: { value: Period; label: string }[] = [
  { value: "3", label: "3M" },
  { value: "6", label: "6M" },
  { value: "12", label: "1A" },
];

export function Dashboard() {
  const { data, scope, setScope } = useStore();
  const [period, setPeriod] = useState<Period>("12");
  const scopeName = scope === null ? "du foyer" : `de ${data.members.find((m) => m.id === scope)?.name}`;

  const t = useMemo(() => totals(data, scope), [data, scope]);
  const series = useMemo(() => netWorthSeries(data, scope).slice(-(Number(period) + 1)), [data, scope, period]);
  const categories = useMemo(() => byCategory(data, scope), [data, scope]);
  const pistes = useMemo(() => insights(data, scope).slice(0, 3), [data, scope]);
  const members = useMemo(() => memberLines(data), [data]);
  const periodDelta = series.length > 1 ? series[series.length - 1].value - series[0].value : 0;
  const lastMonth = formatMonthLong(latestMonth(data));

  return (
    <main className="flex flex-col gap-6">
      <header className="on-aurora flex flex-col items-center gap-3 py-4 text-center">
        <span className="text-[15px] text-muted">Patrimoine net {scopeName}</span>
        <h1 className="text-6xl font-bold leading-none tracking-[-0.045em] sm:text-8xl">{formatEuro(t.net)}</h1>
        <p className="text-lg font-medium">
          <Delta value={t.monthDelta} suffix="ce mois" />
          <span className="text-white/65"> · </span>
          <Delta value={t.yearDelta} suffix="sur un an" />
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          <Link href="/saisir" className="glass-pill px-7 py-3.5 text-base font-semibold">
            Saisir {lastMonth.split(" ")[0]}
          </Link>
          <ScopePicker />
        </div>
      </header>

      {scope !== null ? <EnvelopeGauges memberId={scope} /> : null}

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
          <Link href="/pistes" className="glass-button mt-1 self-start">
            Voir toutes les pistes
          </Link>
          <p className="mt-auto text-[13px] text-white/65">Pistes informatives, pas des conseils en investissement.</p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <MonthSummary />
        <div className="min-w-0 lg:col-span-2">
          <Goals />
        </div>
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
                <Delta value={c.delta} className="w-20 text-right text-[13px]" />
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
                  onClick={() => setScope(m.id)}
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
              <Link href="/saisir" className="glass-tile flex flex-col justify-center gap-1 p-3.5 hover:bg-white/10">
                <span className="text-[13px] text-muted">Mettre à jour</span>
                <span className="text-xl font-semibold">Mes soldes</span>
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

/** Le mois en cours en un coup d'œil : entrées, dépenses, reste, et les catégories qui dépassent. */
function MonthSummary() {
  const { data, scope } = useStore();
  const month = latestMonth(data);
  const f = cashflow(data, scope, month);
  // Plafonds personnels : on les compare membre par membre.
  const over = data.members
    .filter((m) => scope === null || m.id === scope)
    .flatMap((m) => {
      const mine = budgetAmounts(data, m.id, month);
      return BUDGET_CATEGORIES.filter((c) => {
        const cap = m.budgetTargets?.[c.id];
        return cap !== undefined && (mine[c.id] ?? 0) > cap;
      }).map((c) => ({ key: `${m.id}-${c.id}`, label: scope === null ? `${c.label} · ${m.name}` : c.label, excess: (mine[c.id] ?? 0) - (m.budgetTargets?.[c.id] ?? 0) }));
    });
  const rows = [
    { label: "Entrées", value: f.income, tone: "text-gain" },
    { label: "Dépenses", value: -f.spent, tone: "" },
  ];
  return (
    <section aria-labelledby="mois" className="glass-panel flex flex-col gap-4 p-7">
      <h2 id="mois" className="text-[17px] font-semibold">
        Budget de {formatMonthLong(month)}
      </h2>
      <div className="flex flex-col gap-2 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between">
            <span className="text-muted">{r.label}</span>
            <span className={`font-semibold ${r.tone}`}>{formatEuro(Math.round(r.value))}</span>
          </div>
        ))}
        <div className="flex items-baseline justify-between border-t border-white/10 pt-2">
          <span>Reste</span>
          <span className={`text-xl font-bold ${f.rest < 0 ? "text-loss" : ""}`}>{formatEuro(Math.round(f.rest))}</span>
        </div>
      </div>
      {over.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-[rgba(248,113,113,0.1)] p-3.5 text-[13px]">
          <span className="font-semibold text-loss">Plafonds dépassés</span>
          {over.slice(0, 4).map((o) => (
            <span key={o.key} className="flex justify-between gap-3">
              <span>{o.label}</span>
              <span className="text-loss">+{formatEuro(Math.round(o.excess))}</span>
            </span>
          ))}
        </div>
      ) : f.known ? (
        <p className="text-[13px] text-muted">Aucun plafond dépassé ce mois-ci.</p>
      ) : (
        <p className="text-[13px] text-muted">Aucune dépense saisie ce mois-ci.</p>
      )}
      <Link href="/budget" className="glass-button mt-auto self-start">
        Ajouter une dépense
      </Link>
    </section>
  );
}

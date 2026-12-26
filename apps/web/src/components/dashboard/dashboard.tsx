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
  const { data, me, scope, setScope } = useStore();
  const today = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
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
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-[15px] text-muted">{today}</p>
            <h1 className="font-serif text-3xl sm:text-4xl">Bonjour {me.name}</h1>
          </div>
          <Link href="/saisir" className="cf-primary self-start px-5 text-[15px] sm:self-auto">
            Saisir les soldes de {lastMonth.split(" ")[0]}
          </Link>
        </div>
        <div className="self-start">
          <ScopePicker />
        </div>
      </header>

      <section aria-labelledby="net" className="cf-card flex flex-col gap-8 p-6 sm:p-8 lg:flex-row lg:items-stretch">
        <div className="flex flex-col gap-4 lg:w-[340px] lg:shrink-0">
          <h2 id="net" className="text-[13px] font-medium uppercase tracking-[0.06em] text-muted">
            Patrimoine net {scopeName}
          </h2>
          <p className="font-serif text-5xl leading-none sm:text-6xl">{formatEuro(t.net)}</p>
          <p className="flex flex-wrap gap-2 text-sm">
            <span className={`rounded px-2.5 py-1 ${t.monthDelta < 0 ? "bg-loss-soft" : "bg-[#e8f4ee]"}`}>
              <Delta value={t.monthDelta} suffix="ce mois" className="!font-medium" />
            </span>
            <span className={`rounded px-2.5 py-1 ${t.yearDelta < 0 ? "bg-loss-soft" : "bg-[#e8f4ee]"}`}>
              <Delta value={t.yearDelta} suffix="sur un an" className="!font-medium" />
            </span>
          </p>
          <div className="mt-auto flex gap-8 border-t border-line pt-5 text-sm">
            <div className="flex flex-col gap-1">
              <span className="text-muted">Ce que vous possédez</span>
              <span className="font-semibold">{formatEuro(t.assets)}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted">Ce que vous devez</span>
              <span className={`font-semibold ${t.debts < 0 ? "text-loss" : ""}`}>{formatEuro(Math.abs(t.debts))}</span>
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Delta value={periodDelta} suffix="sur la période" className="text-sm" />
            <Segmented label="Période" options={PERIODS} value={period} onChange={setPeriod} size="sm" />
          </div>
          <EvolutionChart data={series} />
        </div>
      </section>

      {scope !== null ? <EnvelopeGauges memberId={scope} /> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <section aria-labelledby="cat" className="cf-card flex min-w-0 flex-col gap-3 p-7 text-sm lg:col-span-2">
          <h2 id="cat" className="mb-1 font-serif text-[21px]">Par catégorie</h2>
          {categories.map((c) => (
            <div
              key={c.category}
              className={`flex items-baseline justify-between gap-3 ${c.category === "credit" ? "mt-1 border-t border-line pt-3" : ""}`}
            >
              <span className={c.category === "credit" ? "text-muted" : ""}>{CATEGORY_LABELS[c.category]}</span>
              <span className="flex items-baseline gap-3">
                <span className={`font-semibold ${c.value < 0 ? "text-loss" : ""}`}>{formatEuro(c.value)}</span>
                <Delta value={c.delta} className="w-20 text-right text-[13px]" />
              </span>
            </div>
          ))}
        </section>
        <MonthSummary />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {scope === null ? (
          <section aria-labelledby="membres" className="cf-card flex min-w-0 flex-col gap-3.5 p-7 lg:col-span-2">
            <h2 id="membres" className="font-serif text-[21px]">Membres</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setScope(m.id)}
                  className="cf-tile flex cursor-pointer flex-col gap-1 p-3.5 text-left transition-colors hover:bg-canvas"
                >
                  <span className="text-[13px] text-muted">{m.name}</span>
                  <span className="text-xl font-semibold">{formatEuro(m.net)}</span>
                  <Delta value={m.monthRatio} kind="percent" suffix="ce mois" className="text-[13px]" />
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section aria-labelledby="bilan" className="cf-card flex min-w-0 flex-col gap-3.5 p-7 lg:col-span-2">
            <h2 id="bilan" className="font-serif text-[21px]">Bilan {scopeName}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="cf-tile flex flex-col gap-1 p-3.5">
                <span className="text-[13px] text-muted">Actifs</span>
                <span className="text-xl font-semibold">{formatEuro(t.assets)}</span>
              </div>
              <div className="cf-tile flex flex-col gap-1 p-3.5">
                <span className="text-[13px] text-muted">Crédits</span>
                <span className={`text-xl font-semibold ${t.debts < 0 ? "text-loss" : ""}`}>{formatEuro(t.debts)}</span>
              </div>
              <Link href="/saisir" className="cf-tile flex flex-col justify-center gap-1 p-3.5 hover:bg-canvas">
                <span className="text-[13px] text-muted">Mettre à jour</span>
                <span className="text-xl font-semibold">Mes soldes</span>
              </Link>
            </div>
          </section>
        )}
        <section aria-labelledby="pistes" className="cf-card flex flex-col gap-3 border-[#eadfc6] !bg-[#fbf8f1] p-7">
          <h2 id="pistes" className="font-serif text-[21px]">Pistes du mois</h2>
          {pistes.length === 0 ? (
            <p className="text-sm text-muted">Rien à signaler ce mois-ci.</p>
          ) : (
            pistes.map((p) => (
              <div key={p.id} className="cf-tile flex flex-col gap-1 p-3.5">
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
          <Link href="/pistes" className="cf-button mt-1 self-start">
            Voir toutes les pistes
          </Link>
          <p className="mt-auto text-[13px] text-muted">Pistes informatives, pas des conseils en investissement.</p>
        </section>
      </div>

      <Goals />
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
    <section aria-labelledby="mois" className="cf-card flex flex-col gap-4 p-7">
      <h2 id="mois" className="font-serif text-[21px]">
        Budget de {formatMonthLong(month)}
      </h2>
      <div className="flex flex-col gap-2 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between">
            <span className="text-muted">{r.label}</span>
            <span className={`font-semibold ${r.tone}`}>{formatEuro(Math.round(r.value))}</span>
          </div>
        ))}
        <div className="flex items-baseline justify-between border-t border-line pt-2">
          <span>Reste</span>
          <span className={`text-xl font-bold ${f.rest < 0 ? "text-loss" : ""}`}>{formatEuro(Math.round(f.rest))}</span>
        </div>
      </div>
      {over.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-md bg-loss-soft p-3.5 text-[13px]">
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
      <Link href="/budget" className="cf-button mt-auto self-start">
        Ajouter une dépense
      </Link>
    </section>
  );
}

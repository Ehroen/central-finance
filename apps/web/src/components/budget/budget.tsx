"use client";

import { useMemo, useState } from "react";
import { split, wheel } from "@cf/domain/budget";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { latestMonth, nextMonth, previousMonth } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";
import { BudgetWheel } from "./budget-wheel";
import { Cashflow } from "./cashflow";
import { Envelopes } from "./envelopes";
import { QuickAdd } from "./quick-add";
import { Subscriptions } from "./subscriptions";
import { TransactionsList } from "./transactions-list";

const pct = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });

export function Budget() {
  const { data, scope } = useStore();
  const last = latestMonth(data);
  const monthList = useMemo(() => {
    const out = [nextMonth(last)];
    while (out.length < 7) out.unshift(previousMonth(out[0]));
    return out;
  }, [last]);
  const [month, setMonth] = useState(last);
  const w = wheel(data, scope, month);
  const s = split(data, scope, month);
  const history = monthList.filter((m) => m <= month).slice(-6);
  const who = scope === null ? "du foyer" : `de ${data.members.find((m) => m.id === scope)?.name}`;

  return (
    <main className="flex flex-col gap-6">
      <PageHeader title="Budget" subtitle={`Ce qui entre, ce qui sort et ce qui reste ${who}.`}>
        <label className="flex items-center gap-2 text-sm text-muted">
          <span className="sr-only">Mois</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="glass-input !w-auto !rounded-full !py-2.5 font-semibold text-white">
            {monthList.map((m) => (
              <option key={m} value={m}>
                {formatMonthLong(m)}
              </option>
            ))}
          </select>
        </label>
        <ScopePicker />
      </PageHeader>

      <QuickAdd month={month} />

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Cashflow month={month} months={history} />
        </div>
        <section aria-labelledby="regle" className="glass-panel flex flex-col gap-5 p-5 sm:p-7 lg:col-span-2">
          <div className="flex flex-col gap-1">
            <h2 id="regle" className="text-[17px] font-semibold">
              Règle 50 / 30 / 20
            </h2>
            <p className="text-[13px] text-muted">50 % pour les besoins, 30 % pour les envies, 20 % pour l&apos;épargne.</p>
          </div>
          {s.income === 0 ? (
            <p className="text-sm text-muted">Renseigne le revenu mensuel dans la page Foyer, ou ajoute une entrée d&apos;argent, pour activer ce calcul.</p>
          ) : (
            <>
              <RuleBar label="Besoins" value={s.besoins} ratio={s.ratios.besoins} target={0.5} over />
              <RuleBar label="Envies (abonnements compris)" value={s.envies} ratio={s.ratios.envies} target={0.3} over />
              <RuleBar label="Épargne possible" value={s.epargne} ratio={s.ratios.epargne} target={0.2} />
            </>
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <section aria-labelledby="roue" className="glass-panel flex flex-col gap-4 p-5 sm:p-7 lg:col-span-2">
          <h2 id="roue" className="text-[17px] font-semibold">
            Roue budgétaire
          </h2>
          <BudgetWheel slices={w.slices} income={w.income} spent={w.spent} />
          <ul className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
            {w.slices.map((sl) => (
              <li key={sl.id} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: sl.color }} />
                  <span className={sl.kind === "epargne" ? "font-semibold text-gain" : ""}>{sl.label}</span>
                </span>
                <span className="font-semibold">{formatEuro(Math.round(sl.value))}</span>
              </li>
            ))}
          </ul>
        </section>
        <div className="lg:col-span-3">
          <Envelopes month={month} />
        </div>
      </div>

      <TransactionsList month={month} />

      <Subscriptions />
    </main>
  );
}

function RuleBar({ label, value, ratio, target, over }: { label: string; value: number; ratio: number; target: number; over?: boolean }) {
  const bad = over ? ratio > target : ratio < target;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span>
          <span className={`font-semibold ${bad ? "text-loss" : "text-gain"}`}>{pct.format(ratio)}</span>
          <span className="text-muted"> · {formatEuro(Math.round(value))}</span>
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-white/10" role="img" aria-label={`${label} : ${pct.format(ratio)}, objectif ${pct.format(target)}`}>
        <div className={`h-full rounded-full ${bad ? "bg-loss" : "bg-gain"}`} style={{ width: `${Math.min(1, ratio) * 100}%` }} />
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-white/70" style={{ left: `${target * 100}%` }} />
      </div>
    </div>
  );
}

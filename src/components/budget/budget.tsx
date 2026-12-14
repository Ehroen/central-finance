"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { budgetAmounts, split, subscriptionsMonthly, wheel } from "@/lib/budget";
import { formatEuro, formatMonthLong, formatMonthShort } from "@/lib/format";
import { latestMonth, nextMonth, previousMonth } from "@/lib/portfolio";
import { useStore } from "@/lib/store";
import { BUDGET_CATEGORIES } from "@/lib/types";
import { MoneyInput } from "@/components/ui/money-input";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";
import { BudgetWheel } from "./budget-wheel";
import { Subscriptions } from "./subscriptions";

const pct = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });

export function Budget() {
  const { data, scope, setBudgetAmount, copyBudget, clearBudget } = useStore();
  const last = latestMonth(data);
  const monthList = useMemo(() => {
    const out = [nextMonth(last)];
    while (out.length < 7) out.unshift(previousMonth(out[0]));
    return out;
  }, [last]);
  const [month, setMonth] = useState(last);
  const w = wheel(data, scope, month);
  const s = split(data, scope, month);
  const amounts = budgetAmounts(data, scope, month);
  const subs = subscriptionsMonthly(data, scope);
  const canEdit = scope !== null;
  const history = monthList.slice(0, -1).map((m) => ({
    date: m,
    value: Math.round(Object.values(budgetAmounts(data, scope, m)).reduce((a, v) => a + (v ?? 0), 0) + subs),
  }));
  const who = scope === null ? "du foyer" : `de ${data.members.find((m) => m.id === scope)?.name}`;

  return (
    <main className="flex flex-col gap-6">
      <PageHeader title="Budget" subtitle={`Les dépenses ${who}, mois par mois, et ce qu'il reste pour épargner.`}>
        <ScopePicker />
      </PageHeader>

      <label className="flex items-center gap-3 self-start text-sm text-muted">
        Mois
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="glass-input !w-auto !rounded-full !py-2 font-semibold text-white">
          {monthList.map((m) => (
            <option key={m} value={m}>
              {formatMonthLong(m)}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-5 lg:grid-cols-5">
        <section aria-labelledby="roue" className="glass-panel flex flex-col gap-4 p-7 lg:col-span-3">
          <h2 id="roue" className="text-[17px] font-semibold">
            Roue budgétaire
          </h2>
          <div className="grid items-center gap-6 md:grid-cols-2">
            <BudgetWheel slices={w.slices} income={w.income} spent={w.spent} />
            <ul className="flex flex-col gap-2 text-sm">
              {w.slices.map((sl) => (
                <li key={sl.id} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: sl.color }} />
                    <span className={sl.kind === "epargne" ? "font-semibold text-gain" : ""}>{sl.label}</span>
                  </span>
                  <span className="font-semibold">{formatEuro(Math.round(sl.value))}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="regle" className="glass-panel flex flex-col gap-5 p-7 lg:col-span-2">
          <div className="flex flex-col gap-1">
            <h2 id="regle" className="text-[17px] font-semibold">
              Règle 50 / 30 / 20
            </h2>
            <p className="text-[13px] text-muted">50 % pour les besoins, 30 % pour les envies, 20 % pour l&apos;épargne.</p>
          </div>
          {s.income === 0 ? (
            <p className="text-sm text-muted">Renseigne le revenu mensuel dans la page Foyer pour activer ce calcul.</p>
          ) : (
            <>
              <RuleBar label="Besoins" value={s.besoins} ratio={s.ratios.besoins} target={0.5} over />
              <RuleBar label="Envies (abonnements compris)" value={s.envies} ratio={s.ratios.envies} target={0.3} over />
              <RuleBar label="Épargne possible" value={s.epargne} ratio={s.ratios.epargne} target={0.2} />
            </>
          )}
          <div className="mt-auto flex flex-col gap-2">
            <span className="text-[13px] text-muted">Dépenses des 6 derniers mois</span>
            <div className="h-[110px]" role="img" aria-label="Total des dépenses par mois sur 6 mois">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={history} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <XAxis dataKey="date" tickFormatter={formatMonthShort} tick={{ fill: "rgba(255,255,255,0.6)", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.05)" }}
                    contentStyle={{ background: "rgba(20,14,30,0.9)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 14, color: "#fff" }}
                    labelFormatter={(d) => formatMonthLong(String(d))}
                    formatter={(v) => [formatEuro(Number(v)), "Dépenses"]}
                  />
                  <Bar dataKey="value" radius={[6, 6, 6, 6]} fill="#c084fc" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </div>

      <section aria-labelledby="postes" className="glass-panel flex flex-col gap-4 p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="postes" className="text-[17px] font-semibold">
            Dépenses de {formatMonthLong(month)}
          </h2>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="glass-button" onClick={() => scope && clearBudget(scope, month)}>
                Remettre à zéro
              </button>
              <button type="button" className="glass-button" onClick={() => scope && copyBudget(scope, previousMonth(month), month)}>
                Reprendre {formatMonthLong(previousMonth(month))}
              </button>
            </div>
          ) : null}
        </div>
        {canEdit ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {BUDGET_CATEGORIES.map((c) => (
              <MoneyInput
                key={`${month}-${scope}-${c.id}`}
                label={c.label}
                value={amounts[c.id] ?? ""}
                placeholder="0"
                onChange={(v) => scope && setBudgetAmount(scope, month, c.id, v === "" ? 0 : Number(v))}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Vue du foyer : la somme des budgets de chaque membre. Choisis un membre pour saisir ses dépenses.</p>
        )}
        <p className="text-[13px] text-muted">Les abonnements ({formatEuro(Math.round(subs))} par mois) sont comptés automatiquement, pas besoin de les saisir ici.</p>
      </section>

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

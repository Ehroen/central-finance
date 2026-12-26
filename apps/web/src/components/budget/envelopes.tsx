"use client";

import { useState } from "react";
import { budgetAmounts, manualAmounts, targetsOf, transactionsOf } from "@cf/domain/budget";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { previousMonth } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import { BUDGET_CATEGORIES, type BudgetCategory } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";

/** Enveloppes : dépensé par catégorie, comparé au plafond du mois. */
export function Envelopes({ month }: { month: string }) {
  const { data, scope, setBudgetAmount, setBudgetTarget, copyBudget, clearBudget } = useStore();
  const [open, setOpen] = useState<BudgetCategory | null>(null);
  const spent = budgetAmounts(data, scope, month);
  const manual = manualAmounts(data, scope, month);
  // Les plafonds sont personnels : en vue foyer, on montre seulement les dépenses.
  const targets = scope === null ? {} : targetsOf(data, scope);
  const detail = transactionsOf(data, scope, month).filter((t) => t.type === "depense");
  const canEdit = scope !== null;
  const max = Math.max(1, ...BUDGET_CATEGORIES.map((c) => Math.max(spent[c.id] ?? 0, targets[c.id] ?? 0)));

  return (
    <section aria-labelledby="enveloppes" className="glass-panel flex flex-col gap-4 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="enveloppes" className="text-[17px] font-semibold">
            Dépenses par catégorie
          </h2>
          <p className="text-[13px] text-muted">{canEdit ? "Touche une catégorie pour saisir un total ou fixer un plafond." : "Choisis un membre pour saisir des totaux ou fixer des plafonds."}</p>
        </div>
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
      <ul className="flex flex-col">
        {BUDGET_CATEGORIES.map((c) => {
          const value = spent[c.id] ?? 0;
          const cap = targets[c.id];
          const over = cap !== undefined && value > cap;
          const count = detail.filter((t) => t.category === c.id).length;
          const isOpen = open === c.id;
          return (
            <li key={c.id} className="border-t border-white/10 first:border-t-0">
              <button
                type="button"
                disabled={!canEdit}
                aria-expanded={canEdit ? isOpen : undefined}
                onClick={() => setOpen(isOpen ? null : c.id)}
                className="flex w-full flex-col gap-2 py-3 text-left enabled:cursor-pointer"
              >
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: c.color }} />
                    <span className="font-semibold">{c.label}</span>
                    {count > 0 ? <span className="text-[13px] text-muted">{count} mouvement{count > 1 ? "s" : ""}</span> : null}
                  </span>
                  <span>
                    <span className={`font-semibold ${over ? "text-loss" : ""}`}>{formatEuro(Math.round(value))}</span>
                    {cap !== undefined ? <span className="text-muted"> / {formatEuro(cap)}</span> : null}
                  </span>
                </span>
                <span className="relative h-2 rounded-full bg-white/10" role="img" aria-label={`${c.label} : ${formatEuro(Math.round(value))}${cap !== undefined ? ` sur un plafond de ${formatEuro(cap)}` : ""}`}>
                  <span
                    className={`absolute inset-y-0 left-0 rounded-full ${over ? "bg-loss" : ""}`}
                    style={{ width: `${(value / max) * 100}%`, background: over ? undefined : c.color }}
                  />
                  {cap !== undefined ? <span className="absolute -top-1 h-4 w-0.5 rounded bg-white/80" style={{ left: `${(cap / max) * 100}%` }} /> : null}
                </span>
                {over ? <span className="text-[13px] text-loss">Plafond dépassé de {formatEuro(Math.round(value - cap))}</span> : null}
              </button>
              {isOpen && scope ? (
                <div className="mb-3 grid gap-3 rounded-2xl bg-white/[0.04] p-4 sm:grid-cols-2">
                  <MoneyInput
                    label={`Total saisi pour ${formatMonthLong(month)}${count > 0 ? " (en plus des mouvements)" : ""}`}
                    value={manual[c.id] ?? ""}
                    placeholder="0"
                    onChange={(v) => setBudgetAmount(scope, month, c.id, v === "" ? 0 : Number(v))}
                  />
                  <MoneyInput
                    label="Plafond mensuel"
                    value={data.members.find((m) => m.id === scope)?.budgetTargets?.[c.id] ?? ""}
                    placeholder="Aucun"
                    onChange={(v) => setBudgetTarget(scope, c.id, v === "" ? null : Number(v))}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

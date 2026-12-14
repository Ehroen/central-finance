import { BUDGET_CATEGORIES, monthlyCost, type BudgetCategory, type Data } from "./types";
import type { Scope } from "./portfolio";

const inScope = (memberId: string, scope: Scope) => scope === null || memberId === scope;

export function incomeOf(data: Data, scope: Scope): number {
  return data.members.filter((m) => inScope(m.id, scope)).reduce((s, m) => s + m.monthlyIncome, 0);
}

/** Dépenses saisies pour un mois, par catégorie (somme du foyer si scope = null). */
export function budgetAmounts(data: Data, scope: Scope, month: string): Partial<Record<BudgetCategory, number>> {
  const out: Partial<Record<BudgetCategory, number>> = {};
  for (const b of data.budgets) {
    if (b.month !== month || !inScope(b.memberId, scope)) continue;
    for (const [k, v] of Object.entries(b.amounts)) {
      const key = k as BudgetCategory;
      out[key] = (out[key] ?? 0) + (v ?? 0);
    }
  }
  return out;
}

export function hasBudget(data: Data, scope: Scope, month: string): boolean {
  return data.budgets.some((b) => b.month === month && inScope(b.memberId, scope) && Object.values(b.amounts).some((v) => (v ?? 0) > 0));
}

export function subscriptionsOf(data: Data, scope: Scope) {
  return data.subscriptions.filter((s) => inScope(s.memberId, scope));
}

export function subscriptionsMonthly(data: Data, scope: Scope): number {
  return subscriptionsOf(data, scope).reduce((s, sub) => s + monthlyCost(sub), 0);
}

export type Slice = { id: string; label: string; value: number; color: string; kind: "besoin" | "envie" | "epargne" };

/** La roue budgétaire : dépenses par catégorie, abonnements, et ce qui reste pour épargner. */
export function wheel(data: Data, scope: Scope, month: string): { slices: Slice[]; income: number; spent: number; saved: number } {
  const amounts = budgetAmounts(data, scope, month);
  const slices: Slice[] = BUDGET_CATEGORIES.filter((c) => (amounts[c.id] ?? 0) > 0).map((c) => ({
    id: c.id,
    label: c.label,
    value: amounts[c.id] ?? 0,
    color: c.color,
    kind: c.kind,
  }));
  const subs = subscriptionsMonthly(data, scope);
  if (subs > 0) slices.push({ id: "abonnements", label: "Abonnements", value: Math.round(subs), color: "#e879f9", kind: "envie" });
  const income = incomeOf(data, scope);
  const spent = slices.reduce((s, x) => s + x.value, 0);
  const saved = Math.max(0, income - spent);
  if (saved > 0) slices.push({ id: "epargne", label: "Épargne possible", value: saved, color: "#3ddc97", kind: "epargne" });
  return { slices, income, spent, saved };
}

/** Répartition besoins / envies / épargne, à comparer à la règle 50 / 30 / 20. */
export function split(data: Data, scope: Scope, month: string) {
  const { slices, income } = wheel(data, scope, month);
  const sum = (kind: Slice["kind"]) => slices.filter((s) => s.kind === kind).reduce((a, s) => a + s.value, 0);
  const besoins = sum("besoin");
  const envies = sum("envie");
  const epargne = sum("epargne");
  const ratio = (v: number) => (income > 0 ? v / income : 0);
  return { income, besoins, envies, epargne, ratios: { besoins: ratio(besoins), envies: ratio(envies), epargne: ratio(epargne) } };
}

import { BUDGET_CATEGORIES, monthlyCost, type BudgetCategory, type Data, type Goal, type Transaction } from "./types";
import { balanceAt, latestMonth, previousMonth, type Scope } from "./portfolio";

const inScope = (memberId: string, scope: Scope) => scope === null || memberId === scope;

/** Le mois (AAAA-MM-01) d'une date ISO. */
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/** Revenu habituel déclaré dans Foyer. */
export function incomeOf(data: Data, scope: Scope): number {
  return data.members.filter((m) => inScope(m.id, scope)).reduce((s, m) => s + m.monthlyIncome, 0);
}

export function transactionsOf(data: Data, scope: Scope, month?: string): Transaction[] {
  return data.transactions.filter((t) => inScope(t.memberId, scope) && (!month || monthOf(t.date) === month));
}

/**
 * Revenus d'un mois : les entrées d'argent saisies, et pour chaque membre qui n'en a saisi
 * aucune, son revenu habituel. `declared` indique la part qui vient du revenu habituel.
 */
export function incomeFor(data: Data, scope: Scope, month: string): { total: number; entered: number; declared: number } {
  let entered = 0;
  let declared = 0;
  for (const m of data.members.filter((x) => inScope(x.id, scope))) {
    const own = data.transactions.filter((t) => t.memberId === m.id && t.type === "revenu" && monthOf(t.date) === month);
    if (own.length > 0) entered += own.reduce((s, t) => s + t.amount, 0);
    else declared += m.monthlyIncome;
  }
  return { total: entered + declared, entered, declared };
}

/** Totaux mensuels saisis à la main, par catégorie (somme du foyer si scope = null). */
export function manualAmounts(data: Data, scope: Scope, month: string): Partial<Record<BudgetCategory, number>> {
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

/** Dépenses d'un mois par catégorie : totaux saisis à la main plus dépenses détaillées. */
export function budgetAmounts(data: Data, scope: Scope, month: string): Partial<Record<BudgetCategory, number>> {
  const out = manualAmounts(data, scope, month);
  for (const t of transactionsOf(data, scope, month)) {
    if (t.type !== "depense") continue;
    const key = t.category as BudgetCategory;
    out[key] = (out[key] ?? 0) + t.amount;
  }
  return out;
}

export function hasBudget(data: Data, scope: Scope, month: string): boolean {
  return Object.values(budgetAmounts(data, scope, month)).some((v) => (v ?? 0) > 0);
}

/** Plafonds mensuels par catégorie (somme des membres du périmètre). */
export function targetsOf(data: Data, scope: Scope): Partial<Record<BudgetCategory, number>> {
  const out: Partial<Record<BudgetCategory, number>> = {};
  for (const m of data.members.filter((x) => inScope(x.id, scope))) {
    for (const [k, v] of Object.entries(m.budgetTargets ?? {})) {
      const key = k as BudgetCategory;
      if (v) out[key] = (out[key] ?? 0) + v;
    }
  }
  return out;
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
    value: Math.round(amounts[c.id] ?? 0),
    color: c.color,
    kind: c.kind,
  }));
  const subs = subscriptionsMonthly(data, scope);
  if (subs > 0) slices.push({ id: "abonnements", label: "Abonnements", value: Math.round(subs), color: "#e879f9", kind: "envie" });
  const income = incomeFor(data, scope, month).total;
  const spent = slices.reduce((s, x) => s + x.value, 0);
  const saved = Math.max(0, income - spent);
  if (saved > 0) slices.push({ id: "epargne", label: "Épargne possible", value: Math.round(saved), color: "#3ddc97", kind: "epargne" });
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

/** Flux d'un mois : revenus, dépenses (abonnements compris) et reste. */
export function cashflow(data: Data, scope: Scope, month: string) {
  const income = incomeFor(data, scope, month);
  const spentCategories = Object.values(budgetAmounts(data, scope, month)).reduce((a, v) => a + (v ?? 0), 0);
  const spent = spentCategories + subscriptionsMonthly(data, scope);
  return { income: income.total, incomeDeclared: income.declared, spent, rest: income.total - spent, known: spentCategories > 0 };
}

/** Moyenne des dépenses d'une catégorie sur les 3 mois précédents (mois sans saisie ignorés). */
export function averageBefore(data: Data, scope: Scope, month: string, category: BudgetCategory): number | null {
  const values: number[] = [];
  let m = month;
  for (let i = 0; i < 3; i++) {
    m = previousMonth(m);
    if (!hasBudget(data, scope, m)) continue;
    values.push(budgetAmounts(data, scope, m)[category] ?? 0);
  }
  return values.length >= 2 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Prélèvements d'un mois, triés par jour. Les annuels tombent un mois sur douze : on les met à part. */
export function upcomingDebits(data: Data, scope: Scope) {
  const subs = subscriptionsOf(data, scope);
  const monthly = subs.filter((s) => s.frequency === "mensuel").sort((a, b) => (a.day ?? 31) - (b.day ?? 31));
  const yearly = subs.filter((s) => s.frequency === "annuel");
  return { monthly, yearly };
}

/** Progression d'un objectif d'épargne. */
export function goalProgress(data: Data, goal: Goal) {
  const account = goal.accountId ? data.accounts.find((a) => a.id === goal.accountId) : undefined;
  const month = latestMonth(data);
  const saved = account ? Math.max(0, balanceAt(account, month)) : goal.saved;
  const ratio = goal.target > 0 ? Math.min(1, saved / goal.target) : 0;
  let monthsLeft: number | null = null;
  if (goal.deadline) {
    const [y1, m1] = month.split("-").map(Number);
    const [y2, m2] = goal.deadline.split("-").map(Number);
    monthsLeft = Math.max(0, (y2 - y1) * 12 + (m2 - m1));
  }
  const remaining = Math.max(0, goal.target - saved);
  const perMonth = monthsLeft && monthsLeft > 0 ? remaining / monthsLeft : null;
  return { saved, ratio, remaining, monthsLeft, perMonth, account };
}

export function goalsOf(data: Data, scope: Scope): Goal[] {
  return data.goals.filter((g) => inScope(g.memberId, scope));
}

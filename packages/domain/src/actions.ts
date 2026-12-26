// Les modifications possibles des données, décrites comme des actions.
// La même fonction applyAction sert dans le navigateur (affichage immédiat)
// et sur le serveur (écriture dans la base), pour garder un seul comportement.

import { SEED_DATA } from "./seed";
import type { Account, BudgetCategory, Data, Goal, Member, PropertyDetails, PropertyEstimate, Subscription, Transaction } from "./types";

export type AccountPatch = Partial<Pick<Account, "name" | "institution" | "category" | "regulated" | "owners">>;

/** Ce que l'on saisit d'un bien. Les estimations, elles, sont calculées par le service immobilier. */
export type PropertyInput = Omit<PropertyDetails, "estimates">;

export type Action =
  | { type: "saveStatements"; date: string; entries: { accountId: string; balance: number }[] }
  | { type: "addAccount"; account: Omit<Account, "statements" | "property">; openingBalance: number; date: string }
  | { type: "updateAccount"; accountId: string; patch: AccountPatch }
  | { type: "deleteAccount"; accountId: string }
  | { type: "saveProperty"; accountId: string; property: PropertyInput }
  | { type: "updateMember"; memberId: string; patch: Partial<Omit<Member, "id">> }
  | { type: "addMember"; id: string; name: string }
  | { type: "setBudgetAmount"; memberId: string; month: string; category: BudgetCategory; amount: number }
  | { type: "copyBudget"; memberId: string; fromMonth: string; toMonth: string }
  | { type: "clearBudget"; memberId: string; month: string }
  | { type: "setBudgetTarget"; memberId: string; category: BudgetCategory; amount: number | null }
  | { type: "saveSubscription"; sub: Subscription }
  | { type: "deleteSubscription"; id: string }
  | { type: "addTransaction"; transaction: Transaction }
  | { type: "deleteTransaction"; id: string }
  | { type: "saveGoal"; goal: Goal }
  | { type: "deleteGoal"; id: string }
  | { type: "resetDemo" }
  /** Efface tout, sauf le membre qui le demande (« Commencer avec un foyer vide »). */
  | { type: "startEmpty"; memberId: string }
  | { type: "importData"; data: Data };

export const EMPTY_DATA: Data = { members: [], accounts: [], budgets: [], subscriptions: [], transactions: [], goals: [] };

export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const upsert = <T extends { id: string }>(list: T[], item: T) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);

export function applyAction(d: Data, action: Action): Data {
  switch (action.type) {
    case "saveStatements":
      return {
        ...d,
        accounts: d.accounts.map((a) => {
          const entry = action.entries.find((e) => e.accountId === a.id);
          if (!entry) return a;
          const others = a.statements.filter((s) => s.date !== action.date);
          return { ...a, statements: [...others, { date: action.date, balance: entry.balance }].sort((x, y) => x.date.localeCompare(y.date)) };
        }),
      };
    case "addAccount":
      return { ...d, accounts: [...d.accounts, { ...action.account, statements: [{ date: action.date, balance: action.openingBalance }] }] };
    case "updateAccount":
      return { ...d, accounts: d.accounts.map((a) => (a.id === action.accountId ? { ...a, ...action.patch } : a)) };
    case "deleteAccount":
      return {
        ...d,
        accounts: d.accounts
          .filter((a) => a.id !== action.accountId)
          .map((a) => (a.property?.loanAccountId === action.accountId ? { ...a, property: { ...a.property, loanAccountId: undefined } } : a)),
        goals: d.goals.map((g) => (g.accountId === action.accountId ? { ...g, accountId: undefined } : g)),
      };
    case "saveProperty":
      return { ...d, accounts: d.accounts.map((a) => (a.id === action.accountId ? { ...a, property: { ...action.property, estimates: a.property?.estimates } } : a)) };
    case "updateMember":
      return { ...d, members: d.members.map((m) => (m.id === action.memberId ? { ...m, ...action.patch } : m)) };
    case "addMember":
      return { ...d, members: [...d.members, { id: action.id, name: action.name, role: "membre", monthlyIncome: 0, idleThreshold: 2000, emergencyMonths: 3 }] };
    case "setBudgetAmount": {
      const { memberId, month, category, amount } = action;
      const exists = d.budgets.some((b) => b.memberId === memberId && b.month === month);
      const budgets = exists
        ? d.budgets.map((b) => (b.memberId === memberId && b.month === month ? { ...b, amounts: { ...b.amounts, [category]: amount } } : b))
        : [...d.budgets, { memberId, month, amounts: { [category]: amount } }];
      return { ...d, budgets };
    }
    case "copyBudget": {
      const from = d.budgets.find((b) => b.memberId === action.memberId && b.month === action.fromMonth);
      if (!from) return d;
      const rest = d.budgets.filter((b) => !(b.memberId === action.memberId && b.month === action.toMonth));
      return { ...d, budgets: [...rest, { memberId: action.memberId, month: action.toMonth, amounts: { ...from.amounts } }] };
    }
    case "clearBudget":
      return { ...d, budgets: d.budgets.filter((b) => !(b.memberId === action.memberId && b.month === action.month)) };
    case "setBudgetTarget":
      return {
        ...d,
        members: d.members.map((m) => {
          if (m.id !== action.memberId) return m;
          const targets = { ...m.budgetTargets };
          if (action.amount && action.amount > 0) targets[action.category] = action.amount;
          else delete targets[action.category];
          return { ...m, budgetTargets: targets };
        }),
      };
    case "saveSubscription":
      return { ...d, subscriptions: upsert(d.subscriptions, action.sub) };
    case "deleteSubscription":
      return { ...d, subscriptions: d.subscriptions.filter((s) => s.id !== action.id) };
    case "addTransaction":
      return { ...d, transactions: [...d.transactions, action.transaction] };
    case "deleteTransaction":
      return { ...d, transactions: d.transactions.filter((t) => t.id !== action.id) };
    case "saveGoal":
      return { ...d, goals: upsert(d.goals, action.goal) };
    case "deleteGoal":
      return { ...d, goals: d.goals.filter((g) => g.id !== action.id) };
    case "resetDemo":
      return SEED_DATA;
    case "startEmpty":
      return { ...EMPTY_DATA, members: d.members.filter((m) => m.id === action.memberId).map((m) => ({ ...m, budgetTargets: undefined })) };
    case "importData":
      return normalizeData(action.data);
  }
}

/** Les anciennes sauvegardes ne gardaient que la dernière estimation d'un bien. */
function withHistory(account: Account): Account {
  if (!account.property || !("estimate" in account.property)) return account;
  const { estimate, ...property } = account.property as PropertyDetails & { estimate?: PropertyEstimate };
  return { ...account, property: { ...property, estimates: property.estimates ?? (estimate ? [estimate] : undefined) } };
}

/** Complète des données d'une version précédente (ancienne sauvegarde du navigateur) avec les nouveautés. */
export function normalizeData(saved: Partial<Data>): Data {
  const fresh = !saved.transactions;
  return {
    ...SEED_DATA,
    ...saved,
    accounts: (saved.accounts ?? SEED_DATA.accounts).map(withHistory),
    // Les dépenses de décembre de Matthieu sont passées en détail dans les données de démonstration.
    budgets: (saved.budgets ?? SEED_DATA.budgets).filter((b) => !(fresh && b.memberId === "matthieu" && b.month === "2026-12-01")),
    members: (saved.members ?? SEED_DATA.members).map((m) => ({ ...m, budgetTargets: m.budgetTargets ?? SEED_DATA.members.find((x) => x.id === m.id)?.budgetTargets })),
    transactions: saved.transactions ?? SEED_DATA.transactions,
    goals: saved.goals ?? SEED_DATA.goals,
    subscriptions: (saved.subscriptions ?? SEED_DATA.subscriptions).map((s) => ({ ...s, day: s.day ?? SEED_DATA.subscriptions.find((x) => x.id === s.id)?.day })),
  };
}

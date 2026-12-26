// Règles du service budget : ce qu'un membre voit et peut modifier. Le calcul lui-même
// vient de applyAction (@cf/domain), la même fonction que celle du site.

import { applyAction, type Action } from "@cf/domain/actions";
import type { BudgetData, BudgetTargets, Member } from "@cf/domain/types";
import { HttpError, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";

export const BUDGET_ACTIONS = new Set<Action["type"]>([
  "setBudgetAmount", "copyBudget", "clearBudget", "setBudgetTarget",
  "saveSubscription", "deleteSubscription", "addTransaction", "deleteTransaction", "saveGoal", "deleteGoal",
  "resetDemo", "importData", "startEmpty",
]);

/** Ce qui appartient à ces membres. */
export function onlyMembers(data: BudgetData, ids: string[]): BudgetData {
  const theirs = <T extends { memberId: string }>(list: T[]) => list.filter((x) => ids.includes(x.memberId));
  return {
    targets: Object.fromEntries(Object.entries(data.targets).filter(([id]) => ids.includes(id))),
    budgets: theirs(data.budgets),
    transactions: theirs(data.transactions),
    subscriptions: theirs(data.subscriptions),
    goals: theirs(data.goals),
  };
}

/** Un membre voit seulement ses propres budget, plafonds, mouvements, abonnements et objectifs. */
export function visibleBudget(data: BudgetData, caller: Caller): BudgetData {
  if (isPrivileged(caller)) return data;
  return onlyMembers(data, caller.memberId ? [caller.memberId] : []);
}

export function assertCanWrite(before: BudgetData, caller: Caller, action: Action) {
  if (!BUDGET_ACTIONS.has(action.type)) throw new HttpError(400, `Action non gérée par le service budget : ${action.type}.`);
  if (isPrivileged(caller)) return;
  const me = caller.memberId;
  const self = (memberId: string) => {
    if (memberId !== me) throw new HttpError(403, "Tu ne peux modifier que tes propres données.");
  };
  const ownedBy = (list: { id: string; memberId: string }[], id: string) => {
    const item = list.find((x) => x.id === id);
    if (item) self(item.memberId);
  };
  switch (action.type) {
    case "setBudgetAmount":
    case "copyBudget":
    case "clearBudget":
    case "setBudgetTarget":
      return self(action.memberId);
    case "saveSubscription":
      ownedBy(before.subscriptions, action.sub.id);
      return self(action.sub.memberId);
    case "deleteSubscription":
      return ownedBy(before.subscriptions, action.id);
    case "addTransaction":
      ownedBy(before.transactions, action.transaction.id); // un identifiant déjà pris remplace le mouvement
      return self(action.transaction.memberId);
    case "deleteTransaction":
      return ownedBy(before.transactions, action.id);
    case "saveGoal":
      ownedBy(before.goals, action.goal.id);
      return self(action.goal.memberId);
    case "deleteGoal":
      return ownedBy(before.goals, action.id);
    default:
      requireAdmin(caller);
  }
}

/** applyAction travaille sur des membres : on lui en présente de réduits, avec leurs plafonds. */
const toMembers = (targets: BudgetTargets, also?: string): Member[] =>
  [...new Set([...Object.keys(targets), ...(also ? [also] : [])])].map((id) => ({ id, name: "", role: "membre", monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 0, budgetTargets: targets[id] }));

/** Le budget après l'action. */
export function applyToBudget({ targets, ...lists }: BudgetData, action: Action): BudgetData {
  const members = toMembers(targets, "memberId" in action ? action.memberId : undefined);
  const { budgets, subscriptions, transactions, goals, members: after } = applyAction({ ...lists, members, accounts: [] }, action);
  const kept = after.filter((m) => m.budgetTargets && Object.keys(m.budgetTargets).length > 0);
  return { budgets, subscriptions, transactions, goals, targets: Object.fromEntries(kept.map((m) => [m.id, m.budgetTargets!])) };
}

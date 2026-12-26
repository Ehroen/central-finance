// Règles d'accès du noyau : ce qu'un membre voit et peut modifier.

import type { Action } from "@cf/domain/actions";
import type { Data } from "@cf/domain/types";
import { HttpError, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";

export const NOYAU_ACTIONS = new Set<Action["type"]>([
  "updateMember", "addMember", "setBudgetAmount", "copyBudget", "clearBudget", "setBudgetTarget",
  "saveSubscription", "deleteSubscription", "addTransaction", "deleteTransaction", "saveGoal", "deleteGoal",
  // deleteAccount : détache les objectifs liés au compte supprimé.
  "deleteAccount", "resetDemo", "importData",
]);

/** Un membre voit ses propres budget, mouvements, abonnements et objectifs ; des autres, seulement le prénom. */
export function visibleSlice(data: Data, caller: Caller): Data {
  if (isPrivileged(caller)) return data;
  const me = caller.memberId;
  const mine = <T extends { memberId: string }>(list: T[]) => list.filter((x) => x.memberId === me);
  return {
    ...data,
    members: data.members.map((m) => (m.id === me ? m : { ...m, monthlyIncome: 0, budgetTargets: undefined })),
    budgets: mine(data.budgets),
    transactions: mine(data.transactions),
    subscriptions: mine(data.subscriptions),
    goals: mine(data.goals),
  };
}

export function assertCanWrite(before: Data, caller: Caller, action: Action) {
  if (!NOYAU_ACTIONS.has(action.type)) throw new HttpError(400, `Action non gérée par le noyau : ${action.type}.`);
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
    case "updateMember":
      self(action.memberId);
      if (action.patch.role) throw new HttpError(403, "Seul l'administrateur change les rôles.");
      return;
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
      return self(action.transaction.memberId);
    case "deleteTransaction":
      return ownedBy(before.transactions, action.id);
    case "saveGoal":
      ownedBy(before.goals, action.goal.id);
      return self(action.goal.memberId);
    case "deleteGoal":
      return ownedBy(before.goals, action.id);
    case "deleteAccount":
      return; // le service patrimoine a déjà vérifié que le compte est à lui
    default:
      requireAdmin(caller);
  }
}

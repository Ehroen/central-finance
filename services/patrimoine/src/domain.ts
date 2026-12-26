// Règles du service patrimoine : quelles actions il traite, qui voit quels comptes,
// qui peut modifier quoi. Le calcul lui-même vient de applyAction (@cf/domain),
// la même fonction que celle du site, pour garder un seul comportement.

import { applyAction, type AccountPatch, type Action } from "@cf/domain/actions";
import type { Account, Data } from "@cf/domain/types";
import { HttpError, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";

export const PATRIMOINE_ACTIONS = new Set<Action["type"]>(["saveStatements", "addAccount", "updateAccount", "deleteAccount", "resetDemo", "importData", "startEmpty"]);

const owns = (a: Account, memberId: string | null) => a.owners.some((o) => o.memberId === memberId);

/** Un membre voit les comptes dont il est titulaire (comptes joints compris) ; l'admin voit tout. */
export function visibleAccounts(accounts: Account[], caller: Caller): Account[] {
  return isPrivileged(caller) ? accounts : accounts.filter((a) => owns(a, caller.memberId));
}

/** Refuse ce qu'un membre n'a pas le droit de faire. */
export function assertCanWrite(accounts: Account[], caller: Caller, action: Action) {
  // Un identifiant déjà pris écraserait le compte de quelqu'un.
  if (action.type === "addAccount" && accounts.some((a) => a.id === action.account.id)) throw new HttpError(409, "Ce compte existe déjà.");
  if (isPrivileged(caller)) return;
  const mine = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    if (a && !owns(a, caller.memberId)) throw new HttpError(403, "Ce compte appartient à un autre membre.");
  };
  switch (action.type) {
    case "saveStatements":
      action.entries.forEach((e) => mine(e.accountId));
      return;
    case "addAccount":
      if (!owns(action.account as Account, caller.memberId)) throw new HttpError(403, "Un membre ne peut créer que ses propres comptes.");
      return;
    case "updateAccount":
      mine(action.accountId);
      if (action.patch.owners && !action.patch.owners.some((o) => o.memberId === caller.memberId)) throw new HttpError(403, "Tu ne peux pas te retirer d'un compte.");
      return;
    case "deleteAccount":
      mine(action.accountId);
      return;
    default:
      requireAdmin(caller);
  }
}

const shell = (accounts: Account[]): Data => ({ members: [], accounts, budgets: [], subscriptions: [], transactions: [], goals: [] });

/** Ce qui se modifie dans un compte. Le reste (son identifiant, surtout) est ignoré. */
const PATCHABLE: (keyof AccountPatch)[] = ["name", "institution", "category", "regulated", "owners"];

function onlyPatchable(action: Action): Action {
  if (action.type !== "updateAccount") return action;
  return { ...action, patch: Object.fromEntries(PATCHABLE.filter((k) => k in action.patch).map((k) => [k, action.patch[k]])) };
}

/** Les comptes après l'action. */
export function applyToAccounts(accounts: Account[], action: Action): Account[] {
  if (!PATRIMOINE_ACTIONS.has(action.type)) throw new HttpError(400, `Action non gérée par le service patrimoine : ${action.type}.`);
  // Les biens (données de démonstration, sauvegarde) sont l'affaire du service immobilier.
  return applyAction(shell(accounts), onlyPatchable(action)).accounts.map(({ property: _property, ...account }) => account); // eslint-disable-line @typescript-eslint/no-unused-vars
}

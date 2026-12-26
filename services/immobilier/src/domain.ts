// Règles du service immobilier. Un bien appartient aux titulaires de son compte, que seul
// le service patrimoine connaît : on reçoit ici les comptes visibles par l'appelant.

import type { PropertyInput } from "@cf/domain/actions";
import type { Account, Property } from "@cf/domain/types";
import { HttpError, isPrivileged, type Caller } from "@cf/service-kit";

export type VisibleAccount = Pick<Account, "id" | "category">;

/** Refuse le bien d'un autre, ou un compte qui n'est pas un bien. */
export function assertOwns(accounts: VisibleAccount[], caller: Caller, accountId: string) {
  const account = accounts.find((a) => a.id === accountId);
  if (!account) throw isPrivileged(caller) ? new HttpError(404, "Ce bien n'existe pas.") : new HttpError(403, "Ce bien appartient à un autre membre.");
  if (account.category !== "immobilier") throw new HttpError(400, "Ce compte n'est pas un bien immobilier.");
}

/** Le crédit choisi doit être visible par l'appelant, sauf s'il était déjà relié (par l'admin, par exemple). */
export function assertLoan(accounts: VisibleAccount[], property: PropertyInput, old: Property | undefined) {
  const id = property.loanAccountId;
  if (!id || id === old?.loanAccountId) return;
  if (accounts.find((a) => a.id === id)?.category !== "credit") throw new HttpError(403, "Ce crédit n'existe pas, ou il appartient à un autre membre.");
}

const isNumber = (v: unknown) => typeof v === "number" && Number.isFinite(v);

/** Ce que l'on garde d'une saisie, une fois vérifiée. Rien d'autre n'entre dans la base. */
export function checkProperty(p: PropertyInput | undefined): PropertyInput {
  const refuse = (message: string) => new HttpError(400, message);
  if (!p || typeof p !== "object") throw refuse("Détails du bien manquants.");
  if (!["appartement", "maison"].includes(p.kind)) throw refuse("Choisis appartement ou maison.");
  if (!["a-renover", "correct", "renove"].includes(p.condition)) throw refuse("Choisis l'état du bien.");
  if (!isNumber(p.surface) || p.surface <= 0) throw refuse("La surface doit être plus grande que zéro.");
  const optional = (v: number | undefined | null) => {
    if (v === undefined || v === null) return undefined;
    if (!isNumber(v) || v < 0) throw refuse("Un des nombres saisis n'est pas valable.");
    return v;
  };
  return {
    kind: p.kind,
    communeCode: p.communeCode ? String(p.communeCode) : undefined,
    communeName: String(p.communeName ?? ""),
    surface: p.surface,
    rooms: optional(p.rooms),
    condition: p.condition,
    outdoor: Boolean(p.outdoor),
    poorEnergy: Boolean(p.poorEnergy),
    manualPricePerM2: optional(p.manualPricePerM2),
    purchasePrice: optional(p.purchasePrice),
    purchaseYear: optional(p.purchaseYear),
    loanAccountId: p.loanAccountId ? String(p.loanAccountId) : undefined,
  };
}

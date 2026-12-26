// Ce que garde le service conseil : taux des livrets réglementés (avec leur historique)
// et seuils des règles qui donnent les pistes. Les valeurs sont dans sa base ; il n'y a
// ici que les types, les libellés et les seuils d'origine.

import type { RegulatedKind } from "./types";

export const REGULATED_LABELS: Record<RegulatedKind, string> = { "livret-a": "Livret A", ldds: "LDDS", lep: "LEP" };
export const REGULATED_KINDS = Object.keys(REGULATED_LABELS) as RegulatedKind[];

/** Taux (0,017 = 1,7 %) et plafond d'un livret. */
export type Rate = { rate: number; ceiling: number };

/** Les taux des trois livrets à partir d'une date (AAAA-MM-JJ). */
export type RateChange = { from: string; rates: Record<RegulatedKind, Rate>; source?: string };

/** Les taux en vigueur à une date : le dernier changement déjà arrivé. */
export function ratesAt(history: RateChange[], date: string): RateChange | undefined {
  return history.filter((h) => h.from <= date).sort((a, b) => a.from.localeCompare(b.from)).at(-1);
}

/** Seuils des règles. « part » : une part du revenu ou d'un montant (0,3 = 30 %). */
export const RULES = {
  lepMaxIncome: { label: "Revenu mensuel sous lequel proposer le LEP", unit: "euro", initial: 1700 },
  idleMin: { label: "Argent qui dort : à partir de", unit: "euro", initial: 1000 },
  investFrom: { label: "Proposer de placer à partir de (par mois)", unit: "euro", initial: 100 },
  wantsShare: { label: "Part du revenu à ne pas dépasser en envies", unit: "part", initial: 0.3 },
  savingsShare: { label: "Part du revenu à épargner au minimum", unit: "part", initial: 0.1 },
  subscriptionsShare: { label: "Part du revenu à ne pas dépasser en abonnements", unit: "part", initial: 0.05 },
  unusualShare: { label: "Dépense inhabituelle : hausse d'au moins", unit: "part", initial: 0.4 },
  unusualMin: { label: "Dépense inhabituelle : et d'au moins", unit: "euro", initial: 60 },
} as const satisfies Record<string, { label: string; unit: "euro" | "part"; initial: number }>;

export type RuleId = keyof typeof RULES;
export type Rules = Record<RuleId, number>;
export const RULE_IDS = Object.keys(RULES) as RuleId[];
export const INITIAL_RULES = Object.fromEntries(RULE_IDS.map((id) => [id, RULES[id].initial])) as Rules;

/** Réglages du service conseil, les mêmes pour tout le foyer. */
export type Advice = {
  /** Les taux en vigueur aujourd'hui. */
  current: RateChange;
  /** Tous les changements, du plus ancien au plus récent ; les derniers peuvent être à venir. */
  history: RateChange[];
  rules: Rules;
};

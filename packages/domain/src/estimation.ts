// Estimation d'un bien immobilier à partir du prix médian au m² de sa commune.
// La même fonction sert dans le formulaire (aperçu pendant la saisie) et dans le service
// immobilier (estimation enregistrée).

import type { PropertyDetails, PropertyEstimate } from "./types";

/** Données de prix d'une commune (source : Terralyse, d'après DVF). */
export type CommunePrice = {
  code: string;
  name: string;
  departement: string;
  /** Prix médian au m² des logements anciens la dernière année, null sous 5 ventes. */
  pricePerM2: number | null;
  year: number;
  sales: number;
  /** Évolution depuis 2021, en %. */
  evolution2021: number | null;
  departementPricePerM2: number | null;
};

export const CONDITION_LABELS: Record<PropertyDetails["condition"], string> = {
  "a-renover": "À rénover",
  correct: "Bon état",
  renove: "Refait à neuf",
};

/** Ajustements appliqués au prix médian, en part du prix. */
export const ADJUSTMENTS = {
  condition: { "a-renover": -0.15, correct: 0, renove: 0.1 } as Record<PropertyDetails["condition"], number>,
  outdoor: 0.05,
  poorEnergy: -0.1,
};

export type Estimate = {
  basePricePerM2: number;
  pricePerM2: number;
  low: number;
  mid: number;
  high: number;
  /** Marge d'incertitude retenue (0,1 = plus ou moins 10 %). */
  spread: number;
  basis: "commune" | "departement" | "manuel";
  year: number;
};

export function estimate(
  details: Pick<PropertyDetails, "surface" | "condition" | "outdoor" | "poorEnergy">,
  source: { commune?: CommunePrice | null; manualPricePerM2?: number | null; year?: number },
): Estimate | null {
  let base: number | null = null;
  let basis: Estimate["basis"] = "manuel";
  let spread = 0.1;
  const commune = source.commune ?? null;
  if (source.manualPricePerM2 && source.manualPricePerM2 > 0) {
    base = source.manualPricePerM2;
    basis = "manuel";
    spread = 0.05;
  } else if (commune?.pricePerM2) {
    base = commune.pricePerM2;
    basis = "commune";
    spread = commune.sales >= 30 ? 0.1 : 0.15;
  } else if (commune?.departementPricePerM2) {
    base = commune.departementPricePerM2;
    basis = "departement";
    spread = 0.2;
  }
  if (!base || details.surface <= 0) return null;

  const factor = 1 + ADJUSTMENTS.condition[details.condition] + (details.outdoor ? ADJUSTMENTS.outdoor : 0) + (details.poorEnergy ? ADJUSTMENTS.poorEnergy : 0);
  const pricePerM2 = Math.round(base * factor);
  const mid = roundTo(pricePerM2 * details.surface, 1000);
  return {
    basePricePerM2: base,
    pricePerM2,
    low: roundTo(mid * (1 - spread), 1000),
    mid,
    high: roundTo(mid * (1 + spread), 1000),
    spread,
    basis,
    year: commune?.year ?? source.year ?? new Date().getUTCFullYear(),
  };
}

const SOURCES: Record<Estimate["basis"], string> = {
  manuel: "Prix au m² saisi",
  commune: "Terralyse (DVF), commune",
  departement: "Terralyse (DVF), département",
};

/** L'estimation telle qu'on la garde dans l'historique. */
export function toHistory(e: Estimate, date: string): PropertyEstimate {
  return { date, pricePerM2: e.pricePerM2, low: e.low, mid: e.mid, high: e.high, year: e.year, source: SOURCES[e.basis] };
}

function roundTo(v: number, step: number) {
  return Math.round(v / step) * step;
}

/** Texte de recherche sans accents ni majuscules. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

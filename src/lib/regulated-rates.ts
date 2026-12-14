import type { RegulatedKind } from "./demo-data";

// Taux et plafonds de l'épargne réglementée, en vigueur depuis le 1er août 2026.
// Source : https://www.info.gouv.fr/public/index.php/actualite/augmentation-du-taux-du-livret-a-a-compter-du-1er-aout-2026
// À mettre à jour à chaque révision (1er février et 1er août). En phase 4,
// cette table sera stockée en base et modifiable par l'admin.

export const REGULATED: Record<RegulatedKind, { label: string; rate: number; ceiling: number }> = {
  "livret-a": { label: "Livret A", rate: 0.017, ceiling: 22950 },
  ldds: { label: "LDDS", rate: 0.017, ceiling: 12000 },
  lep: { label: "LEP", rate: 0.025, ceiling: 10000 },
};

export const RATES_AS_OF = "2026-08-01";

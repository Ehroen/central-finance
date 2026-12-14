// Données fictives du POC. Leur forme suit le modèle de la fiche de cadrage :
// membres, comptes (avec propriétaires et quote-parts) et relevés datés.
// En phase 2, ces objets viendront de la base Supabase.

export type Role = "admin" | "membre";

export type Member = {
  id: string;
  name: string;
  role: Role;
  /** Seuil au-delà duquel l'argent du compte courant « dort ». */
  idleThreshold: number;
};

export type Category =
  | "immobilier"
  | "assurance-vie"
  | "bourse"
  | "epargne-reglementee"
  | "courant"
  | "crypto"
  | "credit";

export type RegulatedKind = "livret-a" | "ldds" | "lep";

export type Owner = { memberId: string; share: number };

export type Statement = { date: string; balance: number };

export type Account = {
  id: string;
  name: string;
  institution: string;
  category: Category;
  regulated?: RegulatedKind;
  owners: Owner[];
  statements: Statement[];
};

export const CATEGORY_LABELS: Record<Category, string> = {
  immobilier: "Immobilier",
  "assurance-vie": "Assurance-vie",
  bourse: "PEA et compte-titres",
  "epargne-reglementee": "Épargne réglementée",
  courant: "Comptes courants",
  crypto: "Crypto",
  credit: "Crédits",
};

export const MEMBERS: Member[] = [
  { id: "matthieu", name: "Matthieu", role: "admin", idleThreshold: 3000 },
  { id: "anne", name: "Anne", role: "membre", idleThreshold: 3000 },
  { id: "arthur", name: "Arthur", role: "membre", idleThreshold: 2000 },
  { id: "jackie", name: "Jackie", role: "membre", idleThreshold: 3000 },
  { id: "marguerite", name: "Marguerite", role: "membre", idleThreshold: 2000 },
  { id: "henri", name: "Henri", role: "membre", idleThreshold: 1000 },
];

/** Les 13 fins de mois du relevé, de décembre 2025 à décembre 2026. */
export const MONTHS: string[] = Array.from({ length: 13 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 11 + i, 1));
  return d.toISOString().slice(0, 10);
});

type Seed = {
  id: string;
  name: string;
  institution: string;
  category: Category;
  regulated?: RegulatedKind;
  owners: Owner[];
  /** Solde au dernier relevé (décembre 2026). */
  current: number;
  /** Croissance mensuelle moyenne (0,004 = 0,4 % par mois). */
  growth: number;
  /** Amplitude des variations d'un mois à l'autre. */
  noise: number;
};

const SEEDS: Seed[] = [
  { id: "rp", name: "Résidence principale", institution: "Bien immobilier", category: "immobilier", owners: [{ memberId: "matthieu", share: 0.5 }, { memberId: "anne", share: 0.5 }], current: 620000, growth: 0.0015, noise: 0 },
  { id: "locatif", name: "Appartement locatif, Lyon", institution: "Bien immobilier", category: "immobilier", owners: [{ memberId: "matthieu", share: 1 }], current: 200000, growth: 0.002, noise: 0 },
  { id: "credit-rp", name: "Crédit résidence principale", institution: "Crédit Agricole", category: "credit", owners: [{ memberId: "matthieu", share: 0.5 }, { memberId: "anne", share: 0.5 }], current: -228000, growth: 0, noise: 0 },
  { id: "credit-locatif", name: "Crédit appartement locatif", institution: "BNP Paribas", category: "credit", owners: [{ memberId: "matthieu", share: 1 }], current: -84400, growth: 0, noise: 0 },
  { id: "av-matthieu", name: "Assurance-vie", institution: "Linxea", category: "assurance-vie", owners: [{ memberId: "matthieu", share: 1 }], current: 72000, growth: 0.005, noise: 0.006 },
  { id: "av-anne", name: "Assurance-vie", institution: "Boursorama", category: "assurance-vie", owners: [{ memberId: "anne", share: 1 }], current: 64400, growth: 0.004, noise: 0.005 },
  { id: "av-jackie", name: "Assurance-vie", institution: "Crédit Mutuel", category: "assurance-vie", owners: [{ memberId: "jackie", share: 1 }], current: 50000, growth: 0.003, noise: 0.004 },
  { id: "pea-matthieu", name: "PEA", institution: "Bourse Direct", category: "bourse", owners: [{ memberId: "matthieu", share: 1 }], current: 58750, growth: 0.009, noise: 0.03 },
  { id: "pea-anne", name: "PEA", institution: "Boursorama", category: "bourse", owners: [{ memberId: "anne", share: 1 }], current: 41000, growth: 0.007, noise: 0.025 },
  { id: "pea-arthur", name: "PEA", institution: "Trade Republic", category: "bourse", owners: [{ memberId: "arthur", share: 1 }], current: 23000, growth: 0.012, noise: 0.035 },
  { id: "cto-jackie", name: "Compte-titres", institution: "Crédit Mutuel", category: "bourse", owners: [{ memberId: "jackie", share: 1 }], current: 20000, growth: -0.015, noise: 0.01 },
  { id: "la-matthieu", name: "Livret A", institution: "La Banque Postale", category: "epargne-reglementee", regulated: "livret-a", owners: [{ memberId: "matthieu", share: 1 }], current: 22950, growth: 0.0014, noise: 0 },
  { id: "la-anne", name: "Livret A", institution: "Boursorama", category: "epargne-reglementee", regulated: "livret-a", owners: [{ memberId: "anne", share: 1 }], current: 22950, growth: 0.0014, noise: 0 },
  { id: "la-arthur", name: "Livret A", institution: "Société Générale", category: "epargne-reglementee", regulated: "livret-a", owners: [{ memberId: "arthur", share: 1 }], current: 22950, growth: 0.006, noise: 0 },
  { id: "ldds-arthur", name: "LDDS", institution: "Société Générale", category: "epargne-reglementee", regulated: "ldds", owners: [{ memberId: "arthur", share: 1 }], current: 4450, growth: 0.02, noise: 0 },
  { id: "la-henri", name: "Livret A", institution: "La Banque Postale", category: "epargne-reglementee", regulated: "livret-a", owners: [{ memberId: "henri", share: 1 }], current: 8000, growth: 0.006, noise: 0 },
  { id: "lep-henri", name: "LEP", institution: "La Banque Postale", category: "epargne-reglementee", regulated: "lep", owners: [{ memberId: "henri", share: 1 }], current: 5800, growth: 0.004, noise: 0 },
  { id: "la-marguerite", name: "Livret A", institution: "Caisse d'Épargne", category: "epargne-reglementee", regulated: "livret-a", owners: [{ memberId: "marguerite", share: 1 }], current: 11200, growth: 0.004, noise: 0 },
  { id: "cc-matthieu", name: "Compte courant", institution: "Boursorama", category: "courant", owners: [{ memberId: "matthieu", share: 1 }], current: 12800, growth: 0.02, noise: 0.15 },
  { id: "cc-anne", name: "Compte courant", institution: "Boursorama", category: "courant", owners: [{ memberId: "anne", share: 1 }], current: 4300, growth: 0, noise: 0.18 },
  { id: "cc-arthur", name: "Compte courant", institution: "Revolut", category: "courant", owners: [{ memberId: "arthur", share: 1 }], current: 2100, growth: 0, noise: 0.25 },
  { id: "cc-jackie", name: "Compte courant", institution: "Crédit Mutuel", category: "courant", owners: [{ memberId: "jackie", share: 1 }], current: 3200, growth: -0.01, noise: 0.15 },
  { id: "cc-marguerite", name: "Compte courant", institution: "Caisse d'Épargne", category: "courant", owners: [{ memberId: "marguerite", share: 1 }], current: 1280, growth: 0, noise: 0.2 },
  { id: "cc-henri", name: "Compte courant", institution: "La Banque Postale", category: "courant", owners: [{ memberId: "henri", share: 1 }], current: 500, growth: 0, noise: 0.3 },
  { id: "crypto-arthur", name: "Portefeuille crypto", institution: "Ledger", category: "crypto", owners: [{ memberId: "arthur", share: 1 }], current: 6120, growth: 0.02, noise: 0.12 },
  { id: "crypto-matthieu", name: "Portefeuille crypto", institution: "Coinbase", category: "crypto", owners: [{ memberId: "matthieu", share: 1 }], current: 5500, growth: 0.015, noise: 0.1 },
];

/** Variation pseudo-aléatoire mais stable d'un rendu à l'autre. */
function wobble(id: string, month: number): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return Math.sin(h + month * 1.7) * 0.6 + Math.sin(h * 0.37 + month * 0.9) * 0.4;
}

function buildStatements(seed: Seed): Statement[] {
  const last = MONTHS.length - 1;
  return MONTHS.map((date, i) => {
    const monthsBack = last - i;
    if (seed.category === "credit") {
      // Un crédit se rembourse : sa dette était plus lourde dans le passé.
      return { date, balance: Math.round(seed.current - 1100 * monthsBack * (seed.id === "credit-rp" ? 1 : 0.45)) };
    }
    const trend = seed.current / Math.pow(1 + seed.growth, monthsBack);
    const jitter = monthsBack === 0 ? 0 : wobble(seed.id, i) * seed.noise;
    return { date, balance: Math.round(trend * (1 + jitter)) };
  });
}

export const ACCOUNTS: Account[] = SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  institution: seed.institution,
  category: seed.category,
  regulated: seed.regulated,
  owners: seed.owners,
  statements: buildStatements(seed),
}));

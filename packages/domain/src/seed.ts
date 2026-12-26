// Données fictives de démonstration : 6 membres, leurs comptes, budgets et abonnements.
// Elles servent de point de départ ; tout ce que la famille saisit ensuite est
// sauvegardé dans le navigateur (voir store.tsx), puis dans Supabase en phase 2.

import type { Account, BudgetMonth, Category, Data, Goal, Member, Owner, PropertyDetails, RegulatedKind, Statement, Subscription, Transaction } from "./types";

export const MEMBERS: Member[] = [
  {
    id: "matthieu",
    name: "Matthieu",
    role: "admin",
    monthlyIncome: 4200,
    idleThreshold: 3000,
    emergencyMonths: 3,
    budgetTargets: { alimentation: 450, restaurants: 200, shopping: 250, loisirs: 200, voyages: 300 },
  },
  { id: "anne", name: "Anne", role: "membre", monthlyIncome: 3600, idleThreshold: 3000, emergencyMonths: 3, budgetTargets: { shopping: 200, restaurants: 180 } },
  { id: "arthur", name: "Arthur", role: "membre", monthlyIncome: 2300, idleThreshold: 2000, emergencyMonths: 3 },
  { id: "jackie", name: "Jackie", role: "membre", monthlyIncome: 2800, idleThreshold: 3000, emergencyMonths: 6 },
  { id: "marguerite", name: "Marguerite", role: "membre", monthlyIncome: 1600, idleThreshold: 2000, emergencyMonths: 3 },
  { id: "henri", name: "Henri", role: "membre", monthlyIncome: 1450, idleThreshold: 1000, emergencyMonths: 3 },
];

/** Les 13 relevés mensuels de démonstration, de décembre 2025 à décembre 2026. */
const MONTHS: string[] = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2025, 11 + i, 1)).toISOString().slice(0, 10));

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

const PROPERTIES: Record<string, PropertyDetails> = {
  rp: { kind: "maison", communeCode: "69034", communeName: "Caluire-et-Cuire", surface: 125, rooms: 5, condition: "correct", outdoor: true, poorEnergy: false, purchasePrice: 545000, purchaseYear: 2019, loanAccountId: "credit-rp",
    estimates: [
      { date: "2026-03-01", pricePerM2: 4290, low: 482_000, mid: 536_000, high: 590_000, year: 2024, source: "Exemple de démonstration" },
      { date: "2026-08-01", pricePerM2: 4210, low: 473_000, mid: 526_000, high: 579_000, year: 2024, source: "Exemple de démonstration" },
    ],
  },
  locatif: { kind: "appartement", communeCode: "69387", communeName: "Lyon 7e Arrondissement", surface: 40, rooms: 2, condition: "correct", outdoor: false, poorEnergy: false, purchasePrice: 182000, purchaseYear: 2018, loanAccountId: "credit-locatif" },
};

const ACCOUNTS: Account[] = SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  institution: seed.institution,
  category: seed.category,
  regulated: seed.regulated,
  owners: seed.owners,
  statements: buildStatements(seed),
  property: PROPERTIES[seed.id],
}));

const BUDGETS: BudgetMonth[] = [
  { memberId: "matthieu", month: "2026-09-01", amounts: { logement: 1180, alimentation: 440, transport: 170, energie: 110, sante: 30, loisirs: 120, restaurants: 180, shopping: 150, voyages: 0, autres: 70 } },
  { memberId: "matthieu", month: "2026-10-01", amounts: { logement: 1180, alimentation: 430, transport: 140, energie: 115, sante: 60, loisirs: 160, restaurants: 190, shopping: 170, voyages: 0, autres: 50 } },
  { memberId: "anne", month: "2026-09-01", amounts: { logement: 1180, alimentation: 370, transport: 85, energie: 60, sante: 40, loisirs: 110, restaurants: 120, shopping: 150, autres: 30 } },
  { memberId: "anne", month: "2026-10-01", amounts: { logement: 1180, alimentation: 395, transport: 90, energie: 60, sante: 20, loisirs: 140, restaurants: 150, shopping: 170, autres: 45 } },
  { memberId: "matthieu", month: "2026-11-01", amounts: { logement: 1180, alimentation: 420, transport: 160, energie: 120, sante: 40, loisirs: 150, restaurants: 210, shopping: 180, voyages: 0, autres: 60 } },
  { memberId: "anne", month: "2026-11-01", amounts: { logement: 1180, alimentation: 380, transport: 90, energie: 60, sante: 70, loisirs: 120, restaurants: 140, shopping: 160, autres: 40 } },
  { memberId: "anne", month: "2026-12-01", amounts: { logement: 1180, alimentation: 410, transport: 95, energie: 60, sante: 30, loisirs: 180, restaurants: 160, shopping: 290, autres: 50 } },
  { memberId: "arthur", month: "2026-12-01", amounts: { logement: 720, alimentation: 310, transport: 75, energie: 45, loisirs: 160, restaurants: 190, shopping: 120, autres: 30 } },
  { memberId: "jackie", month: "2026-12-01", amounts: { logement: 850, alimentation: 360, transport: 140, energie: 90, sante: 60, loisirs: 90, restaurants: 80, shopping: 110, autres: 40 } },
];

const SUBSCRIPTIONS: Subscription[] = [
  { id: "s1", memberId: "matthieu", name: "Netflix", amount: 13.49, frequency: "mensuel", category: "streaming", day: 5 },
  { id: "s2", memberId: "matthieu", name: "Disney+", amount: 9.99, frequency: "mensuel", category: "streaming", day: 12 },
  { id: "s3", memberId: "matthieu", name: "Canal+", amount: 27.99, frequency: "mensuel", category: "streaming", day: 20 },
  { id: "s4", memberId: "matthieu", name: "Spotify Famille", amount: 21.99, frequency: "mensuel", category: "musique", day: 3 },
  { id: "s5", memberId: "matthieu", name: "Forfait mobile", amount: 19.99, frequency: "mensuel", category: "telecom", day: 8 },
  { id: "s6", memberId: "matthieu", name: "Box internet", amount: 39.99, frequency: "mensuel", category: "telecom", day: 8 },
  { id: "s7", memberId: "matthieu", name: "Salle de sport", amount: 34.9, frequency: "mensuel", category: "sport", day: 1 },
  { id: "s8", memberId: "matthieu", name: "iCloud 2 To", amount: 9.99, frequency: "mensuel", category: "logiciel", day: 15 },
  { id: "s9", memberId: "anne", name: "Spotify Premium", amount: 11.12, frequency: "mensuel", category: "musique", day: 10 },
  { id: "s10", memberId: "anne", name: "Forfait mobile", amount: 15.99, frequency: "mensuel", category: "telecom", day: 7 },
  { id: "s11", memberId: "anne", name: "Abonnement presse", amount: 99, frequency: "annuel", category: "presse", day: 2 },
  { id: "s12", memberId: "anne", name: "Yoga", amount: 45, frequency: "mensuel", category: "sport", day: 1 },
  { id: "s13", memberId: "arthur", name: "Netflix", amount: 7.99, frequency: "mensuel", category: "streaming", day: 18 },
  { id: "s14", memberId: "arthur", name: "Forfait mobile", amount: 9.99, frequency: "mensuel", category: "telecom", day: 7 },
  { id: "s15", memberId: "arthur", name: "Abonnement jeux vidéo", amount: 16.99, frequency: "mensuel", category: "logiciel", day: 22 },
  { id: "s16", memberId: "jackie", name: "Forfait mobile", amount: 24.99, frequency: "mensuel", category: "telecom", day: 9 },
  { id: "s17", memberId: "jackie", name: "Assurance habitation", amount: 216, frequency: "annuel", category: "assurance", day: 28 },
];

// Dépenses et revenus détaillés de décembre (Matthieu), comme saisis au fil du mois.
const T: [string, string, number, Transaction["type"], Transaction["category"], string][] = [
  ["matthieu", "2026-12-01", 4200, "revenu", "salaire", "Salaire novembre"],
  ["matthieu", "2026-12-05", 750, "revenu", "loyers", "Loyer appartement Lyon 7e"],
  ["anne", "2026-12-01", 3600, "revenu", "salaire", "Salaire novembre"],
  ["matthieu", "2026-12-02", 1180, "depense", "logement", "Mensualité crédit maison"],
  ["matthieu", "2026-12-03", 128.4, "depense", "alimentation", "Carrefour"],
  ["matthieu", "2026-12-06", 46.2, "depense", "alimentation", "Marché"],
  ["matthieu", "2026-12-09", 92.1, "depense", "alimentation", "Biocoop"],
  ["matthieu", "2026-12-11", 143.3, "depense", "alimentation", "Carrefour"],
  ["matthieu", "2026-12-13", 50, "depense", "alimentation", "Picard"],
  ["matthieu", "2026-12-04", 82, "depense", "transport", "Plein d'essence"],
  ["matthieu", "2026-12-07", 28, "depense", "transport", "Péage"],
  ["matthieu", "2026-12-10", 40, "depense", "transport", "Parking gare"],
  ["matthieu", "2026-12-05", 125, "depense", "energie", "EDF"],
  ["matthieu", "2026-12-08", 25, "depense", "sante", "Pharmacie"],
  ["matthieu", "2026-12-06", 32, "depense", "loisirs", "Cinéma"],
  ["matthieu", "2026-12-12", 108, "depense", "loisirs", "Concert"],
  ["matthieu", "2026-12-04", 64, "depense", "restaurants", "Restaurant japonais"],
  ["matthieu", "2026-12-07", 88, "depense", "restaurants", "Brasserie"],
  ["matthieu", "2026-12-10", 39, "depense", "restaurants", "Livraison repas"],
  ["matthieu", "2026-12-13", 69, "depense", "restaurants", "Anniversaire Anne"],
  ["matthieu", "2026-12-11", 240, "depense", "shopping", "Cadeaux de Noël"],
  ["matthieu", "2026-12-14", 100, "depense", "shopping", "Vêtements"],
  ["matthieu", "2026-12-09", 220, "depense", "voyages", "Train Lyon-Paris"],
  ["matthieu", "2026-12-03", 35, "depense", "autres", "Coiffeur"],
  ["matthieu", "2026-12-12", 45, "depense", "autres", "Divers"],
];

const TRANSACTIONS: Transaction[] = T.map(([memberId, date, amount, type, category, label], i) => ({ id: `t${i + 1}`, memberId, date, amount, type, category, label }));

const GOALS: Goal[] = [
  { id: "g1", memberId: "matthieu", name: "Vacances d'été", target: 3000, saved: 1200, deadline: "2027-07-01" },
  { id: "g2", memberId: "anne", name: "Travaux de la cuisine", target: 12000, saved: 4800, deadline: "2027-09-01" },
  { id: "g3", memberId: "arthur", name: "Apport voiture", target: 8000, saved: 2500, deadline: "2027-12-01" },
];

export const SEED_DATA: Data = { members: MEMBERS, accounts: ACCOUNTS, budgets: BUDGETS, subscriptions: SUBSCRIPTIONS, transactions: TRANSACTIONS, goals: GOALS };

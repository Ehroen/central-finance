// Modèle de données de Central Finance. Il suit la fiche de cadrage et
// deviendra le schéma de la base Supabase en phase 2.

import type { CommunePrice } from "./estimation";

export type Role = "admin" | "membre";

export type Member = {
  id: string;
  name: string;
  role: Role;
  /** Revenu net mensuel, en euros. */
  monthlyIncome: number;
  /** Seuil au-delà duquel l'argent du compte courant « dort ». */
  idleThreshold: number;
  /** Nombre de mois de dépenses visés pour l'épargne de précaution. */
  emergencyMonths: number;
  /** Plafonds mensuels par catégorie de dépense. */
  budgetTargets?: Partial<Record<BudgetCategory, number>>;
};

export type Category =
  | "immobilier"
  | "assurance-vie"
  | "bourse"
  | "epargne-reglementee"
  | "livret"
  | "courant"
  | "crypto"
  | "credit";

export const CATEGORY_LABELS: Record<Category, string> = {
  immobilier: "Immobilier",
  "assurance-vie": "Assurance-vie",
  bourse: "PEA et compte-titres",
  "epargne-reglementee": "Épargne réglementée",
  livret: "Livrets bancaires",
  courant: "Comptes courants",
  crypto: "Crypto",
  credit: "Crédits",
};

export const CATEGORY_ORDER: Category[] = ["immobilier", "assurance-vie", "bourse", "epargne-reglementee", "livret", "courant", "crypto", "credit"];

export type RegulatedKind = "livret-a" | "ldds" | "lep";

export type Owner = { memberId: string; share: number };

/** Un relevé : le solde d'un compte à une date (le 1er du mois). */
export type Statement = { date: string; balance: number };

export type PropertyCondition = "a-renover" | "correct" | "renove";

/** Une estimation calculée par le service immobilier. */
export type PropertyEstimate = {
  /** Mois du calcul (le 1er du mois). */
  date: string;
  pricePerM2: number;
  low: number;
  mid: number;
  high: number;
  /** Année des ventes qui servent de référence. */
  year: number;
  source: string;
};

export type PropertyDetails = {
  kind: "appartement" | "maison";
  communeCode?: string;
  communeName: string;
  /** Prix de la commune au moment de l'estimation (gardé pour recalculer hors ligne). */
  commune?: CommunePrice;
  /** Prix au m² saisi à la main, prioritaire sur celui de la commune. */
  manualPricePerM2?: number;
  surface: number;
  rooms?: number;
  condition: PropertyCondition;
  outdoor: boolean;
  poorEnergy: boolean;
  purchasePrice?: number;
  purchaseYear?: number;
  /** Crédit qui finance ce bien, pour afficher la part réellement possédée. */
  loanAccountId?: string;
  /** Historique des estimations : une par mois, la plus récente en dernier. */
  estimates?: PropertyEstimate[];
};

/** Un bien tel que le garde le service immobilier : accountId est son compte chez patrimoine. */
export type Property = PropertyDetails & { accountId: string };

export type Account = {
  id: string;
  name: string;
  institution: string;
  category: Category;
  regulated?: RegulatedKind;
  owners: Owner[];
  statements: Statement[];
  /** Ajouté à la lecture : vient du service immobilier. */
  property?: PropertyDetails;
};

export type BudgetCategory =
  | "logement"
  | "alimentation"
  | "transport"
  | "energie"
  | "sante"
  | "loisirs"
  | "restaurants"
  | "shopping"
  | "voyages"
  | "autres";

export type BudgetKind = "besoin" | "envie";

export const BUDGET_CATEGORIES: { id: BudgetCategory; label: string; kind: BudgetKind; color: string }[] = [
  { id: "logement", label: "Logement", kind: "besoin", color: "#0E1E3A" },
  { id: "alimentation", label: "Alimentation", kind: "besoin", color: "#2A4A7F" },
  { id: "transport", label: "Transports", kind: "besoin", color: "#4F6FA5" },
  { id: "energie", label: "Énergie et télécom", kind: "besoin", color: "#7F98C2" },
  { id: "sante", label: "Santé", kind: "besoin", color: "#AFC0DB" },
  { id: "loisirs", label: "Loisirs", kind: "envie", color: "#7A5C24" },
  { id: "restaurants", label: "Restaurants", kind: "envie", color: "#A8843F" },
  { id: "shopping", label: "Shopping", kind: "envie", color: "#C9A962" },
  { id: "voyages", label: "Voyages", kind: "envie", color: "#DCC48F" },
  { id: "autres", label: "Autres", kind: "envie", color: "#B7BCC6" },
];

/** Dépenses d'un membre pour un mois, par catégorie. */
export type BudgetMonth = {
  memberId: string;
  month: string;
  amounts: Partial<Record<BudgetCategory, number>>;
};

export type SubscriptionCategory = "streaming" | "musique" | "telecom" | "sport" | "logiciel" | "presse" | "assurance" | "autre";

export const SUBSCRIPTION_CATEGORIES: Record<SubscriptionCategory, string> = {
  streaming: "Streaming vidéo",
  musique: "Musique",
  telecom: "Téléphone et internet",
  sport: "Sport",
  logiciel: "Logiciels et cloud",
  presse: "Presse",
  assurance: "Assurances",
  autre: "Autre",
};

export type Subscription = {
  id: string;
  memberId: string;
  name: string;
  amount: number;
  frequency: "mensuel" | "annuel";
  category: SubscriptionCategory;
  /** Jour du prélèvement dans le mois (1 à 31). */
  day?: number;
};

export type IncomeCategory = "salaire" | "prime" | "loyers" | "allocations" | "remboursement" | "autre-revenu";

export const INCOME_CATEGORIES: { id: IncomeCategory; label: string }[] = [
  { id: "salaire", label: "Salaire" },
  { id: "prime", label: "Prime" },
  { id: "loyers", label: "Loyers perçus" },
  { id: "allocations", label: "Allocations et aides" },
  { id: "remboursement", label: "Remboursement" },
  { id: "autre-revenu", label: "Autre revenu" },
];

/** Une dépense ou une entrée d'argent, saisie au jour le jour. */
export type Transaction = {
  id: string;
  memberId: string;
  /** Date ISO (AAAA-MM-JJ). */
  date: string;
  /** Montant positif ; le sens est donné par type. */
  amount: number;
  type: "depense" | "revenu";
  category: BudgetCategory | IncomeCategory;
  label: string;
};

/** Un objectif d'épargne (vacances, voiture, apport…). */
export type Goal = {
  id: string;
  memberId: string;
  name: string;
  target: number;
  /** Montant déjà mis de côté (ignoré si un compte est lié). */
  saved: number;
  /** Compte dont le solde sert de progression. */
  accountId?: string;
  /** Mois visé (AAAA-MM-01). */
  deadline?: string;
};

export function categoryLabel(id: Transaction["category"]): string {
  return BUDGET_CATEGORIES.find((c) => c.id === id)?.label ?? INCOME_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export type Data = {
  members: Member[];
  accounts: Account[];
  budgets: BudgetMonth[];
  subscriptions: Subscription[];
  transactions: Transaction[];
  goals: Goal[];
};

/** Plafonds de dépense de chaque membre, par identifiant de membre. */
export type BudgetTargets = Record<string, NonNullable<Member["budgetTargets"]>>;

/** La part du service budget : tout sauf les comptes et les membres, avec les plafonds de chacun. */
export type BudgetData = Omit<Data, "accounts" | "members"> & { targets: BudgetTargets };

/** Remet chaque bien (service immobilier) sur son compte (service patrimoine). */
export function withProperties(accounts: Account[], properties: Property[]): Account[] {
  const details = new Map(properties.map(({ accountId, ...property }) => [accountId, property]));
  return accounts.map((a) => (details.has(a.id) ? { ...a, property: details.get(a.id) } : a));
}

/** Assemble les parts que gardent les services : comptes, biens, membres, budget. */
export function assemble({ accounts, properties = [], members, budget: { targets, ...budget } }: { accounts: Account[]; properties?: Property[]; members: Member[]; budget: BudgetData }): Data {
  return { ...budget, accounts: withProperties(accounts, properties), members: members.map((m) => ({ ...m, budgetTargets: targets[m.id] })) };
}

export function monthlyCost(s: Subscription): number {
  return s.frequency === "mensuel" ? s.amount : s.amount / 12;
}

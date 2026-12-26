// Schéma de la base du service budget (data/budget.db).
// Le service est le seul à lire et écrire ces tables. member_id et account_id désignent
// un membre et un compte gérés par d'autres services : pas de clé étrangère entre bases.

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "dépenses, plafonds, mouvements, abonnements, objectifs",
    sql: `
-- Totaux de dépenses saisis à la main, par membre, mois et catégorie.
CREATE TABLE budget_entries (
  member_id TEXT NOT NULL,
  month     TEXT NOT NULL,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL,
  PRIMARY KEY (member_id, month, category)
);

-- Plafonds mensuels par catégorie de dépense.
CREATE TABLE budget_targets (
  member_id TEXT NOT NULL,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL CHECK (amount > 0),
  PRIMARY KEY (member_id, category)
);

-- Mouvements au jour le jour : dépenses et entrées d'argent.
CREATE TABLE transactions (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  date       TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount > 0),
  type       TEXT NOT NULL CHECK (type IN ('depense','revenu')),
  category   TEXT NOT NULL,
  label      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX transactions_member_date ON transactions(member_id, date);

-- Abonnements récurrents.
CREATE TABLE subscriptions (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount >= 0),
  frequency  TEXT NOT NULL CHECK (frequency IN ('mensuel','annuel')),
  category   TEXT NOT NULL,
  debit_day  INTEGER CHECK (debit_day BETWEEN 1 AND 31)
);

-- Objectifs d'épargne, suivis à la main ou par le solde d'un compte.
CREATE TABLE goals (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  target     REAL NOT NULL CHECK (target > 0),
  saved      REAL NOT NULL DEFAULT 0,
  account_id TEXT, -- compte du service patrimoine
  deadline   TEXT
);

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];

// Schéma de la base. Chaque migration s'applique une seule fois, dans l'ordre.
// Écrit en SQL standard autant que possible, pour passer à Postgres (Supabase) plus tard :
// les dates sont des textes ISO (AAAA-MM-JJ), les montants des REAL en euros.

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "schema initial",
    sql: `
-- Membres du foyer. role = admin voit tout, membre ne voit que ses comptes.
CREATE TABLE members (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  role             TEXT NOT NULL DEFAULT 'membre' CHECK (role IN ('admin', 'membre')),
  monthly_income   REAL NOT NULL DEFAULT 0,
  idle_threshold   REAL NOT NULL DEFAULT 2000,
  emergency_months INTEGER NOT NULL DEFAULT 3,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Comptes : courant, livret, PEA, assurance-vie, bien immobilier, crédit…
CREATE TABLE accounts (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  institution    TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL CHECK (category IN ('immobilier','assurance-vie','bourse','epargne-reglementee','livret','courant','crypto','credit')),
  regulated_kind TEXT CHECK (regulated_kind IN ('livret-a','ldds','lep')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Qui possède quoi (comptes joints : plusieurs lignes, parts entre 0 et 1).
CREATE TABLE account_owners (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  share      REAL NOT NULL CHECK (share > 0 AND share <= 1),
  PRIMARY KEY (account_id, member_id)
);
CREATE INDEX account_owners_member ON account_owners(member_id);

-- Relevés : le solde d'un compte au 1er de chaque mois (saisie mensuelle).
CREATE TABLE statements (
  account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month       TEXT NOT NULL,
  balance     REAL NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, month)
);
CREATE INDEX statements_month ON statements(month);

-- Détails d'un bien immobilier (un compte de catégorie immobilier).
CREATE TABLE properties (
  account_id        TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('appartement','maison')),
  commune_code      TEXT,
  commune_name      TEXT NOT NULL DEFAULT '',
  commune_snapshot  TEXT,            -- prix de la commune au moment de l'estimation (JSON)
  surface           REAL NOT NULL,
  rooms             INTEGER,
  condition         TEXT NOT NULL CHECK (condition IN ('a-renover','correct','renove')),
  has_outdoor       INTEGER NOT NULL DEFAULT 0,
  poor_energy       INTEGER NOT NULL DEFAULT 0,
  manual_price_m2   REAL,
  purchase_price    REAL,
  purchase_year     INTEGER,
  loan_account_id   TEXT REFERENCES accounts(id) ON DELETE SET NULL
);

-- Historique des estimations d'un bien (la plus récente est affichée).
CREATE TABLE property_estimates (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id   TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month        TEXT NOT NULL,
  price_m2     REAL NOT NULL,
  low          REAL NOT NULL,
  mid          REAL NOT NULL,
  high         REAL NOT NULL,
  ref_year     INTEGER NOT NULL,
  source       TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX property_estimates_account ON property_estimates(account_id, id);

-- Totaux de dépenses saisis à la main, par membre, mois et catégorie.
CREATE TABLE budget_entries (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  month     TEXT NOT NULL,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL,
  PRIMARY KEY (member_id, month, category)
);

-- Plafonds mensuels par catégorie de dépense.
CREATE TABLE budget_targets (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL CHECK (amount > 0),
  PRIMARY KEY (member_id, category)
);

-- Mouvements au jour le jour : dépenses et entrées d'argent.
CREATE TABLE transactions (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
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
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount >= 0),
  frequency  TEXT NOT NULL CHECK (frequency IN ('mensuel','annuel')),
  category   TEXT NOT NULL,
  debit_day  INTEGER CHECK (debit_day BETWEEN 1 AND 31)
);

-- Objectifs d'épargne, suivis à la main ou par le solde d'un compte.
CREATE TABLE goals (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  target     REAL NOT NULL CHECK (target > 0),
  saved      REAL NOT NULL DEFAULT 0,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  deadline   TEXT
);

-- Taux et plafonds de l'épargne réglementée (révisés le 1er février et le 1er août).
CREATE TABLE regulated_rates (
  kind           TEXT PRIMARY KEY,
  label          TEXT NOT NULL,
  rate           REAL NOT NULL,
  ceiling        REAL NOT NULL,
  effective_from TEXT NOT NULL
);

-- Base de connaissances de l'assistant (fiches d'aide), avec recherche plein texte.
CREATE TABLE knowledge_docs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  tags       TEXT NOT NULL DEFAULT '',
  source     TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE VIRTUAL TABLE knowledge_fts USING fts5(title, body, tags, content='knowledge_docs', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER knowledge_ai AFTER INSERT ON knowledge_docs BEGIN
  INSERT INTO knowledge_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
CREATE TRIGGER knowledge_ad AFTER DELETE ON knowledge_docs BEGIN
  INSERT INTO knowledge_fts(knowledge_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
END;
CREATE TRIGGER knowledge_au AFTER UPDATE ON knowledge_docs BEGIN
  INSERT INTO knowledge_fts(knowledge_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
  INSERT INTO knowledge_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;

-- Questions posées à l'assistant, pour que l'admin puisse relire les échanges.
CREATE TABLE assistant_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  TEXT REFERENCES members(id) ON DELETE SET NULL,
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  tools_used TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Petits réglages de l'application (ex. : données de démonstration modifiées ou non).
CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: "objectifs liés aux comptes du service patrimoine",
    // Les comptes ont quitté cette base : la clé étrangère goals.account_id refusait
    // tout objectif lié à un compte. SQLite ne sait pas retirer une clé étrangère,
    // on recopie donc la table.
    sql: `
CREATE TABLE goals_new (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  target     REAL NOT NULL CHECK (target > 0),
  saved      REAL NOT NULL DEFAULT 0,
  account_id TEXT, -- compte du service patrimoine
  deadline   TEXT
);
INSERT INTO goals_new (id, member_id, name, target, saved, account_id, deadline)
  SELECT id, member_id, name, target, saved, account_id, deadline FROM goals ORDER BY rowid;
DROP TABLE goals;
ALTER TABLE goals_new RENAME TO goals;
`,
  },
  {
    version: 3,
    name: "membres gérés par le service identite",
    // Les membres ont quitté cette base : les tables sont recopiées sans leur clé
    // étrangère vers members. L'ancienne table members reste, pour la reprise.
    sql: `
CREATE TABLE budget_entries_new (
  member_id TEXT NOT NULL,
  month     TEXT NOT NULL,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL,
  PRIMARY KEY (member_id, month, category)
);
INSERT INTO budget_entries_new SELECT member_id, month, category, amount FROM budget_entries ORDER BY rowid;
DROP TABLE budget_entries;
ALTER TABLE budget_entries_new RENAME TO budget_entries;

CREATE TABLE budget_targets_new (
  member_id TEXT NOT NULL,
  category  TEXT NOT NULL,
  amount    REAL NOT NULL CHECK (amount > 0),
  PRIMARY KEY (member_id, category)
);
INSERT INTO budget_targets_new SELECT member_id, category, amount FROM budget_targets ORDER BY rowid;
DROP TABLE budget_targets;
ALTER TABLE budget_targets_new RENAME TO budget_targets;

CREATE TABLE transactions_new (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  date       TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount > 0),
  type       TEXT NOT NULL CHECK (type IN ('depense','revenu')),
  category   TEXT NOT NULL,
  label      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO transactions_new SELECT id, member_id, date, amount, type, category, label, created_at FROM transactions ORDER BY rowid;
DROP TABLE transactions;
ALTER TABLE transactions_new RENAME TO transactions;
CREATE INDEX transactions_member_date ON transactions(member_id, date);

CREATE TABLE subscriptions_new (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount >= 0),
  frequency  TEXT NOT NULL CHECK (frequency IN ('mensuel','annuel')),
  category   TEXT NOT NULL,
  debit_day  INTEGER CHECK (debit_day BETWEEN 1 AND 31)
);
INSERT INTO subscriptions_new SELECT id, member_id, name, amount, frequency, category, debit_day FROM subscriptions ORDER BY rowid;
DROP TABLE subscriptions;
ALTER TABLE subscriptions_new RENAME TO subscriptions;

CREATE TABLE goals_new (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  target     REAL NOT NULL CHECK (target > 0),
  saved      REAL NOT NULL DEFAULT 0,
  account_id TEXT, -- compte du service patrimoine
  deadline   TEXT
);
INSERT INTO goals_new SELECT id, member_id, name, target, saved, account_id, deadline FROM goals ORDER BY rowid;
DROP TABLE goals;
ALTER TABLE goals_new RENAME TO goals;

CREATE TABLE assistant_log_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  TEXT,
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  tools_used TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO assistant_log_new SELECT id, member_id, question, answer, tools_used, created_at FROM assistant_log ORDER BY id;
DROP TABLE assistant_log;
ALTER TABLE assistant_log_new RENAME TO assistant_log;
`,
  },
];

// Schéma de la base du service patrimoine (data/patrimoine.db).
// Le service est le seul à lire et écrire ces tables. member_id désigne un membre
// géré par un autre service : pas de clé étrangère entre bases.

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "comptes, titulaires, relevés, biens",
    sql: `
CREATE TABLE accounts (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  institution    TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL CHECK (category IN ('immobilier','assurance-vie','bourse','epargne-reglementee','livret','courant','crypto','credit')),
  regulated_kind TEXT CHECK (regulated_kind IN ('livret-a','ldds','lep')),
  position       INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Qui possède quoi (comptes joints : plusieurs lignes, parts entre 0 et 1).
CREATE TABLE account_owners (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  member_id  TEXT NOT NULL,
  share      REAL NOT NULL CHECK (share > 0 AND share <= 1),
  PRIMARY KEY (account_id, member_id)
);
CREATE INDEX account_owners_member ON account_owners(member_id);

-- Le solde d'un compte au 1er de chaque mois.
CREATE TABLE statements (
  account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month       TEXT NOT NULL,
  balance     REAL NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, month)
);

-- Détails d'un bien immobilier (passeront au service immobilier).
CREATE TABLE properties (
  account_id        TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('appartement','maison')),
  commune_code      TEXT,
  commune_name      TEXT NOT NULL DEFAULT '',
  commune_snapshot  TEXT,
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

CREATE TABLE property_estimates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month      TEXT NOT NULL,
  price_m2   REAL NOT NULL,
  low        REAL NOT NULL,
  mid        REAL NOT NULL,
  high       REAL NOT NULL,
  ref_year   INTEGER NOT NULL,
  source     TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX property_estimates_account ON property_estimates(account_id);

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];

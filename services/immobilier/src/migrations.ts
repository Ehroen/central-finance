// Schéma de la base du service immobilier (data/immobilier.db).
// account_id et loan_account_id désignent des comptes du service patrimoine :
// pas de clé étrangère entre bases.

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "biens et historique des estimations",
    sql: `
CREATE TABLE properties (
  account_id        TEXT PRIMARY KEY,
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
  loan_account_id   TEXT
);

-- Une estimation par bien et par mois : refaire le calcul dans le mois remplace la précédente.
CREATE TABLE property_estimates (
  account_id  TEXT NOT NULL REFERENCES properties(account_id) ON DELETE CASCADE,
  month       TEXT NOT NULL,
  price_m2    REAL NOT NULL,
  low         REAL NOT NULL,
  mid         REAL NOT NULL,
  high        REAL NOT NULL,
  ref_year    INTEGER NOT NULL,
  source      TEXT NOT NULL,
  computed_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, month)
);

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];

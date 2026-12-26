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
  {
    // Les biens passent au service immobilier. Cette migration tourne avant qu'il ait pu les
    // reprendre : leur contenu est donc mis de côté (format PropertyDetails) avant de retirer
    // les tables. Il n'est plus lu ensuite, et part avec son compte si on supprime celui-ci.
    version: 2,
    name: "biens confiés au service immobilier",
    sql: `
CREATE TABLE legacy_properties (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  property   TEXT NOT NULL
);
INSERT INTO legacy_properties (account_id, property)
SELECT p.account_id, json_object(
  'kind', p.kind, 'communeCode', p.commune_code, 'communeName', p.commune_name, 'commune', json(p.commune_snapshot),
  'surface', p.surface, 'rooms', p.rooms, 'condition', p.condition,
  'outdoor', json(iif(p.has_outdoor, 'true', 'false')), 'poorEnergy', json(iif(p.poor_energy, 'true', 'false')),
  'manualPricePerM2', p.manual_price_m2, 'purchasePrice', p.purchase_price, 'purchaseYear', p.purchase_year, 'loanAccountId', p.loan_account_id,
  'estimates', json((
    SELECT json_group_array(json_object('date', e.month, 'pricePerM2', e.price_m2, 'low', e.low, 'mid', e.mid, 'high', e.high, 'year', e.ref_year, 'source', e.source))
    FROM (SELECT * FROM property_estimates WHERE account_id = p.account_id ORDER BY id) e
  ))
)
FROM properties p ORDER BY p.rowid;
DROP TABLE property_estimates;
DROP TABLE properties;
`,
  },
];

// Schéma de la base du service conseil (data/conseil.db).
// Une base neuve part des taux connus à l'écriture de cette version ; l'admin ajoute les
// suivants depuis la page Foyer.

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "taux réglementés avec historique, seuils des règles",
    sql: `
-- Une ligne par livret et par date d'effet : on ajoute, on n'écrase pas le passé.
CREATE TABLE regulated_rates (
  kind           TEXT NOT NULL CHECK (kind IN ('livret-a','ldds','lep')),
  effective_from TEXT NOT NULL,
  rate           REAL NOT NULL CHECK (rate >= 0),
  ceiling        REAL NOT NULL CHECK (ceiling > 0),
  source         TEXT,
  PRIMARY KEY (kind, effective_from)
);
INSERT INTO regulated_rates (kind, effective_from, rate, ceiling, source) VALUES
  ('livret-a', '2026-08-01', 0.017, 22950, 'https://www.info.gouv.fr/public/index.php/actualite/augmentation-du-taux-du-livret-a-a-compter-du-1er-aout-2026'),
  ('ldds',     '2026-08-01', 0.017, 12000, 'https://www.info.gouv.fr/public/index.php/actualite/augmentation-du-taux-du-livret-a-a-compter-du-1er-aout-2026'),
  ('lep',      '2026-08-01', 0.025, 10000, 'https://www.info.gouv.fr/public/index.php/actualite/augmentation-du-taux-du-livret-a-a-compter-du-1er-aout-2026');

-- Seuils changés par l'admin. Les autres gardent leur valeur d'origine (RULES, @cf/domain/advice).
CREATE TABLE rules (
  id    TEXT PRIMARY KEY,
  value REAL NOT NULL
);
`,
  },
];

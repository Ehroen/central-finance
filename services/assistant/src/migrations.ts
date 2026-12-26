// Schéma de la base du service assistant (data/assistant.db).

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "fiches d'aide avec recherche plein texte, journal des questions",
    sql: `
CREATE TABLE knowledge_docs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  tags       TEXT NOT NULL DEFAULT '',
  source     TEXT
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

-- Les questions posées et leurs réponses, relues par l'admin. created_at : heure UTC.
CREATE TABLE assistant_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  TEXT,
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  tools_used TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];

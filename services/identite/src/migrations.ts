// Schéma de la base du service identite (data/identite.db).
// Les dates de session et d'essais sont en millisecondes, pour comparer simplement.

import type { Migration } from "@cf/service-kit/db";

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "membres, comptes de connexion, sessions",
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

-- Comptes de connexion. Un membre peut ne pas en avoir (enfant : l'admin saisit pour lui).
CREATE TABLE users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id            TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  email                TEXT NOT NULL UNIQUE,            -- en minuscules
  password_hash        TEXT NOT NULL,                   -- scrypt, voir password.ts
  must_change_password INTEGER NOT NULL DEFAULT 0,      -- mot de passe provisoire
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sessions ouvertes. On garde l'empreinte de l'identifiant, pas l'identifiant :
-- une copie de la base ne permet pas de se connecter à la place de quelqu'un.
CREATE TABLE sessions (
  id_hash      TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Essais de connexion ratés, pour les limiter.
CREATE TABLE login_failures (
  email TEXT NOT NULL,
  at    INTEGER NOT NULL
);
CREATE INDEX login_failures_email ON login_failures(email, at);

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`,
  },
];

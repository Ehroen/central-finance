// Socle commun des bases SQLite : une base par service, avec ses migrations numérotées
// et une table app_meta pour les petits réglages internes.

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

export type Db = Database.Database;
export type Migration = { version: number; name: string; sql: string };

/** Ouvre la base et applique les migrations manquantes. « :memory: » pour les tests. */
export function openDatabase(file: string, migrations: Migration[]): Db {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const conn = new Database(file);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  conn.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = new Set((conn.prepare("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version));
  for (const m of migrations) {
    if (done.has(m.version)) continue;
    conn.transaction(() => {
      conn.exec(m.sql);
      conn.prepare("INSERT INTO schema_migrations (version, name) VALUES (?, ?)").run(m.version, m.name);
    })();
  }
  return conn;
}

export function getMeta(conn: Db, key: string): string | null {
  return (conn.prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
}

export function setMeta(conn: Db, key: string, value: string) {
  conn.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

// Base SQLite du service assistant : fiches d'aide et journal des questions.

import Database from "better-sqlite3";
import { existsSync } from "node:fs";
import { dataFile } from "@cf/service-kit";
import { getMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import { KNOWLEDGE } from "./knowledge";
import { MIGRATIONS } from "./migrations";

/** L'ancienne base unique. Plus aucun service ne s'en sert : on y reprend seulement le journal. */
const OLD_FILE = dataFile("central-finance.db");

export function openDb(file = process.env.CF_ASSISTANT_DB ?? dataFile("assistant.db"), oldFile = OLD_FILE): Db {
  const conn = openDatabase(file, MIGRATIONS);
  syncKnowledge(conn);
  if (getMeta(conn, "initialized") !== "1") {
    try {
      takeOverLog(conn, oldFile);
    } catch (err) {
      // Le journal n'empêche pas de répondre : on réessaiera au prochain démarrage.
      console.warn(`[assistant] ancien journal illisible (${err instanceof Error ? err.message : err})`);
    }
  }
  return conn;
}

/** Fiches d'aide : toujours alignées sur le code. */
function syncKnowledge(conn: Db) {
  const save = conn.prepare(
    `INSERT INTO knowledge_docs (slug, title, body, tags, source) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET title = excluded.title, body = excluded.body, tags = excluded.tags, source = excluded.source`,
  );
  conn.transaction(() => {
    for (const k of KNOWLEDGE) save.run(k.slug, k.title, k.body, k.tags, k.source ?? null);
    const slugs = KNOWLEDGE.map((k) => k.slug);
    conn.prepare(`DELETE FROM knowledge_docs WHERE slug NOT IN (${slugs.map(() => "?").join(",")})`).run(...slugs);
  })();
}

/** Au premier lancement, recopie les questions déjà posées. L'ancien fichier n'est pas modifié. */
function takeOverLog(conn: Db, oldFile: string) {
  let rows: unknown[] = [];
  if (existsSync(oldFile)) {
    const old = new Database(oldFile, { readonly: true });
    try {
      const exists = old.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'assistant_log'").get();
      if (exists) rows = old.prepare("SELECT member_id, question, answer, tools_used, created_at FROM assistant_log ORDER BY id").all();
    } finally {
      old.close();
    }
  }
  conn.transaction(() => {
    const insert = conn.prepare("INSERT INTO assistant_log (member_id, question, answer, tools_used, created_at) VALUES (@member_id, @question, @answer, @tools_used, @created_at)");
    for (const row of rows) insert.run(row);
    setMeta(conn, "initialized", "1");
  })();
}

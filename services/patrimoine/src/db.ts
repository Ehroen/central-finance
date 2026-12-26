// Base SQLite du service patrimoine : comptes, titulaires, relevés.

import type { Account, Property, PropertyDetails } from "@cf/domain/types";
import { dataFile } from "@cf/service-kit";
import { getMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import { MIGRATIONS } from "./migrations";

export { getMeta, setMeta, type Db };

export const openDb = (file = process.env.CF_PATRIMOINE_DB ?? dataFile("patrimoine.db")): Db => openDatabase(file, MIGRATIONS);

export const countAccounts = (conn: Db) => (conn.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number }).n;

// ---------- Lecture ----------

type Row = Record<string, unknown>;

export function loadAccounts(conn: Db): Account[] {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];
  const owners = all("SELECT account_id, member_id, share FROM account_owners ORDER BY rowid");
  const statements = all("SELECT account_id, month, balance FROM statements ORDER BY month");

  return all("SELECT * FROM accounts ORDER BY position, rowid").map((r) => {
    const id = String(r.id);
    return {
      id,
      name: String(r.name),
      institution: String(r.institution),
      category: r.category as Account["category"],
      regulated: (r.regulated_kind as Account["regulated"] | null) ?? undefined,
      owners: owners.filter((o) => o.account_id === id).map((o) => ({ memberId: String(o.member_id), share: Number(o.share) })),
      statements: statements.filter((s) => s.account_id === id).map((s) => ({ date: String(s.month), balance: Number(s.balance) })),
    };
  });
}

// ---------- Écriture ----------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function clearAccounts(conn: Db) {
  for (const t of ["legacy_properties", "statements", "account_owners", "accounts"]) conn.prepare(`DELETE FROM ${t}`).run();
}

/** Écrit seulement ce qui a changé entre deux listes de comptes. */
export function writeAccounts(conn: Db, before: Account[], after: Account[]) {
  after.forEach((a, position) => {
    const old = before.find((x) => x.id === a.id);
    if (old && same(old, a)) return;
    conn
      .prepare(
        "INSERT INTO accounts (id, name, institution, category, regulated_kind, position) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, institution = excluded.institution, category = excluded.category, regulated_kind = excluded.regulated_kind",
      )
      .run(a.id, a.name, a.institution, a.category, a.regulated ?? null, position);
    if (!old || !same(old.owners, a.owners)) {
      conn.prepare("DELETE FROM account_owners WHERE account_id = ?").run(a.id);
      for (const o of a.owners) conn.prepare("INSERT INTO account_owners (account_id, member_id, share) VALUES (?, ?, ?)").run(a.id, o.memberId, o.share);
    }
    if (!old || !same(old.statements, a.statements)) {
      const months = new Set(a.statements.map((s) => s.date));
      for (const s of old?.statements ?? []) if (!months.has(s.date)) conn.prepare("DELETE FROM statements WHERE account_id = ? AND month = ?").run(a.id, s.date);
      for (const s of a.statements) {
        const prev = old?.statements.find((x) => x.date === s.date);
        if (prev && prev.balance === s.balance) continue;
        conn
          .prepare("INSERT INTO statements (account_id, month, balance) VALUES (?, ?, ?) ON CONFLICT(account_id, month) DO UPDATE SET balance = excluded.balance, recorded_at = datetime('now')")
          .run(a.id, s.date, s.balance);
      }
    }
  });
  for (const a of before) if (!after.some((x) => x.id === a.id)) conn.prepare("DELETE FROM accounts WHERE id = ?").run(a.id);
}

// ---------- Biens à transmettre au service immobilier ----------

/** Les biens que ce service gardait avant que le service immobilier existe. Lus une fois, pour la reprise. */
export const loadLegacyProperties = (conn: Db): Property[] =>
  (conn.prepare("SELECT account_id, property FROM legacy_properties ORDER BY rowid").all() as Row[]).map((r) => ({ ...(JSON.parse(String(r.property)) as PropertyDetails), accountId: String(r.account_id) }));

/** Des comptes repris du noyau arrivent avec leur bien : on le met de côté pour le service immobilier. */
export function writeLegacyProperties(conn: Db, accounts: Account[]) {
  const insert = conn.prepare("INSERT INTO legacy_properties (account_id, property) VALUES (?, ?)");
  for (const a of accounts) if (a.property) insert.run(a.id, JSON.stringify(a.property));
}

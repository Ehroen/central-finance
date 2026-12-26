// Base SQLite du service patrimoine : comptes, titulaires, relevés, biens.

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { CommunePrice } from "@cf/domain/estimation";
import type { Account, PropertyDetails } from "@cf/domain/types";
import { dataFile } from "@cf/service-kit";
import { MIGRATIONS } from "./migrations";

export type Db = Database.Database;

export function openDb(file = process.env.CF_PATRIMOINE_DB ?? dataFile("patrimoine.db")): Db {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const conn = new Database(file);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  conn.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = new Set((conn.prepare("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version));
  for (const m of MIGRATIONS) {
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

export const countAccounts = (conn: Db) => (conn.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number }).n;

// ---------- Lecture ----------

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

export function loadAccounts(conn: Db): Account[] {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];
  const owners = all("SELECT account_id, member_id, share FROM account_owners ORDER BY rowid");
  const statements = all("SELECT account_id, month, balance FROM statements ORDER BY month");
  const properties = all("SELECT * FROM properties");
  const estimates = all("SELECT * FROM property_estimates ORDER BY id");

  return all("SELECT * FROM accounts ORDER BY position, rowid").map((r) => {
    const id = String(r.id);
    const p = properties.find((x) => x.account_id === id);
    const est = estimates.filter((e) => e.account_id === id).at(-1);
    let property: PropertyDetails | undefined;
    if (p) {
      property = {
        kind: p.kind === "maison" ? "maison" : "appartement",
        communeCode: (p.commune_code as string | null) ?? undefined,
        communeName: String(p.commune_name),
        commune: p.commune_snapshot ? (JSON.parse(String(p.commune_snapshot)) as CommunePrice) : undefined,
        surface: Number(p.surface),
        rooms: num(p.rooms),
        condition: p.condition as PropertyDetails["condition"],
        outdoor: Boolean(p.has_outdoor),
        poorEnergy: Boolean(p.poor_energy),
        manualPricePerM2: num(p.manual_price_m2),
        purchasePrice: num(p.purchase_price),
        purchaseYear: num(p.purchase_year),
        loanAccountId: (p.loan_account_id as string | null) ?? undefined,
        estimate: est
          ? { pricePerM2: Number(est.price_m2), low: Number(est.low), mid: Number(est.mid), high: Number(est.high), year: Number(est.ref_year), source: String(est.source), date: String(est.month) }
          : undefined,
      };
    }
    return {
      id,
      name: String(r.name),
      institution: String(r.institution),
      category: r.category as Account["category"],
      regulated: (r.regulated_kind as Account["regulated"] | null) ?? undefined,
      owners: owners.filter((o) => o.account_id === id).map((o) => ({ memberId: String(o.member_id), share: Number(o.share) })),
      statements: statements.filter((s) => s.account_id === id).map((s) => ({ date: String(s.month), balance: Number(s.balance) })),
      property,
    };
  });
}

// ---------- Écriture ----------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function clearAccounts(conn: Db) {
  for (const t of ["property_estimates", "properties", "statements", "account_owners", "accounts"]) conn.prepare(`DELETE FROM ${t}`).run();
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
  // Les biens après tous les comptes : un bien peut pointer vers le crédit qui le finance.
  const ids = new Set(after.map((a) => a.id));
  for (const a of after) {
    const old = before.find((x) => x.id === a.id);
    if (!old || !same(old.property, a.property)) writeProperty(conn, a, old?.property, ids);
  }
  for (const a of before) if (!after.some((x) => x.id === a.id)) conn.prepare("DELETE FROM accounts WHERE id = ?").run(a.id);
}

function writeProperty(conn: Db, a: Account, old: PropertyDetails | undefined, ids: Set<string>) {
  const p = a.property;
  if (!p) {
    conn.prepare("DELETE FROM properties WHERE account_id = ?").run(a.id);
    return;
  }
  conn
    .prepare(
      `INSERT INTO properties (account_id, kind, commune_code, commune_name, commune_snapshot, surface, rooms, condition, has_outdoor, poor_energy, manual_price_m2, purchase_price, purchase_year, loan_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET kind = excluded.kind, commune_code = excluded.commune_code, commune_name = excluded.commune_name, commune_snapshot = excluded.commune_snapshot,
         surface = excluded.surface, rooms = excluded.rooms, condition = excluded.condition, has_outdoor = excluded.has_outdoor, poor_energy = excluded.poor_energy,
         manual_price_m2 = excluded.manual_price_m2, purchase_price = excluded.purchase_price, purchase_year = excluded.purchase_year, loan_account_id = excluded.loan_account_id`,
    )
    .run(
      a.id,
      p.kind,
      p.communeCode ?? null,
      p.communeName,
      p.commune ? JSON.stringify(p.commune) : null,
      p.surface,
      p.rooms ?? null,
      p.condition,
      p.outdoor ? 1 : 0,
      p.poorEnergy ? 1 : 0,
      p.manualPricePerM2 ?? null,
      p.purchasePrice ?? null,
      p.purchaseYear ?? null,
      // Un crédit absent (supprimé, ou non repris) n'est plus relié au bien.
      p.loanAccountId && ids.has(p.loanAccountId) ? p.loanAccountId : null,
    );
  if (p.estimate && !same(p.estimate, old?.estimate)) {
    const e = p.estimate;
    conn
      .prepare("INSERT INTO property_estimates (account_id, month, price_m2, low, mid, high, ref_year, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(a.id, e.date, e.pricePerM2, e.low, e.mid, e.high, e.year, e.source);
  }
}

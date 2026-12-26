// Base SQLite du service noyau (fichier data/central-finance.db, l'ancienne base unique).
// Le noyau garde ce qui n'est pas encore découpé en services : membres, budget,
// mouvements, abonnements, objectifs, taux, fiches d'aide et journal de l'assistant.
// Les comptes appartiennent désormais au service patrimoine : les anciennes tables
// de comptes ne sont plus que lues, une fois, pour la reprise (loadLegacyAccounts).

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dataFile } from "@cf/service-kit";
import { applyAction, type Action } from "@cf/domain/actions";
import type { CommunePrice } from "@cf/domain/estimation";
import { REGULATED, RATES_AS_OF } from "@cf/domain/regulated-rates";
import { SEED_DATA } from "@cf/domain/seed";
import type { Account, BudgetCategory, Data, Goal, Member, PropertyDetails, Subscription, Transaction } from "@cf/domain/types";
import { KNOWLEDGE } from "./knowledge";
import { MIGRATIONS } from "./migrations";

const DB_FILE = process.env.CENTRAL_FINANCE_DB ?? dataFile("central-finance.db");

type Db = Database.Database;

const globalForDb = globalThis as unknown as { __cfDb?: Db };

export function db(): Db {
  if (!globalForDb.__cfDb) {
    mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const conn = new Database(DB_FILE);
    conn.pragma("journal_mode = WAL");
    conn.pragma("foreign_keys = ON");
    migrate(conn);
    syncReferenceData(conn);
    if ((conn.prepare("SELECT COUNT(*) AS n FROM members").get() as { n: number }).n === 0) {
      conn.transaction(() => {
        writeAll(conn, { ...SEED_DATA, accounts: [] });
        setMeta(conn, "demo", "1");
      })();
    }
    globalForDb.__cfDb = conn;
  }
  return globalForDb.__cfDb;
}

function migrate(conn: Db) {
  conn.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = new Set((conn.prepare("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    conn.transaction(() => {
      conn.exec(m.sql);
      conn.prepare("INSERT INTO schema_migrations (version, name) VALUES (?, ?)").run(m.version, m.name);
    })();
  }
}

/** Taux réglementés et fiches d'aide : toujours alignés sur le code. */
function syncReferenceData(conn: Db) {
  const rate = conn.prepare(
    "INSERT INTO regulated_rates (kind, label, rate, ceiling, effective_from) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind) DO UPDATE SET label = excluded.label, rate = excluded.rate, ceiling = excluded.ceiling, effective_from = excluded.effective_from",
  );
  const doc = conn.prepare(
    "INSERT INTO knowledge_docs (slug, title, body, tags, source) VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET title = excluded.title, body = excluded.body, tags = excluded.tags, source = excluded.source, updated_at = datetime('now') WHERE knowledge_docs.body <> excluded.body OR knowledge_docs.title <> excluded.title OR knowledge_docs.tags <> excluded.tags",
  );
  conn.transaction(() => {
    for (const [kind, r] of Object.entries(REGULATED)) rate.run(kind, r.label, r.rate, r.ceiling, RATES_AS_OF);
    for (const k of KNOWLEDGE) doc.run(k.slug, k.title, k.body, k.tags, k.source ?? null);
  })();
}

/** Les données gérées par le noyau (sans les comptes, qui vivent dans le service patrimoine). */
export function loadSlice(conn: Db = db()): Data {
  return { ...loadData(conn), accounts: [] };
}

/** Comptes de l'ancienne base unique, pour la reprise par le service patrimoine. */
export function loadLegacyAccounts(conn: Db = db()): Account[] {
  return loadData(conn).accounts;
}

export function getMeta(key: string): string | null {
  return (db().prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
}

function setMeta(conn: Db, key: string, value: string) {
  conn.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

// ---------- Lecture ----------

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

function loadData(conn: Db): Data {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];

  const targets = all("SELECT member_id, category, amount FROM budget_targets");
  const members: Member[] = all("SELECT * FROM members ORDER BY created_at, rowid").map((r) => {
    const own = targets.filter((t) => t.member_id === r.id);
    return {
      id: String(r.id),
      name: String(r.name),
      role: r.role === "admin" ? "admin" : "membre",
      monthlyIncome: Number(r.monthly_income),
      idleThreshold: Number(r.idle_threshold),
      emergencyMonths: Number(r.emergency_months),
      budgetTargets: own.length ? Object.fromEntries(own.map((t) => [String(t.category), Number(t.amount)])) : undefined,
    };
  });

  const owners = all("SELECT account_id, member_id, share FROM account_owners ORDER BY rowid");
  const statements = all("SELECT account_id, month, balance FROM statements ORDER BY month");
  const properties = all("SELECT * FROM properties");
  const estimates = all("SELECT * FROM property_estimates ORDER BY id");

  const accounts: Account[] = all("SELECT * FROM accounts ORDER BY created_at, rowid").map((r) => {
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

  const budgetsMap = new Map<string, Data["budgets"][number]>();
  for (const r of all("SELECT member_id, month, category, amount FROM budget_entries ORDER BY month")) {
    const key = `${r.member_id}|${r.month}`;
    const b = budgetsMap.get(key) ?? { memberId: String(r.member_id), month: String(r.month), amounts: {} };
    b.amounts[r.category as BudgetCategory] = Number(r.amount);
    budgetsMap.set(key, b);
  }

  const transactions: Transaction[] = all("SELECT * FROM transactions ORDER BY date, rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    date: String(r.date),
    amount: Number(r.amount),
    type: r.type === "revenu" ? "revenu" : "depense",
    category: r.category as Transaction["category"],
    label: String(r.label),
  }));

  const subscriptions: Subscription[] = all("SELECT * FROM subscriptions ORDER BY rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    name: String(r.name),
    amount: Number(r.amount),
    frequency: r.frequency === "annuel" ? "annuel" : "mensuel",
    category: r.category as Subscription["category"],
    day: num(r.debit_day),
  }));

  const goals: Goal[] = all("SELECT * FROM goals ORDER BY rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    name: String(r.name),
    target: Number(r.target),
    saved: Number(r.saved),
    accountId: (r.account_id as string | null) ?? undefined,
    deadline: (r.deadline as string | null) ?? undefined,
  }));

  return { members, accounts, budgets: [...budgetsMap.values()], subscriptions, transactions, goals };
}

// ---------- Écriture ----------

/** Applique une action à la base, dans une transaction, et renvoie les données à jour. */
export function runAction(action: Action, check?: (before: Data) => void): Data {
  const conn = db();
  return conn.transaction(() => {
    const before = loadSlice(conn);
    check?.(before);
    const after = { ...applyAction(before, action), accounts: [] };
    if (action.type === "resetDemo" || action.type === "importData") {
      clearAll(conn);
      writeAll(conn, after);
      setMeta(conn, "demo", action.type === "resetDemo" ? "1" : "0");
    } else {
      writeDiff(conn, before, after);
      setMeta(conn, "demo", "0");
    }
    return after;
  })();
}

function clearAll(conn: Db) {
  for (const t of ["goals", "subscriptions", "transactions", "budget_targets", "budget_entries", "members"]) {
    conn.prepare(`DELETE FROM ${t}`).run();
  }
}

function writeAll(conn: Db, data: Data) {
  writeDiff(conn, { members: [], accounts: [], budgets: [], subscriptions: [], transactions: [], goals: [] }, data);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Écrit seulement ce qui a changé entre deux états. */
function writeDiff(conn: Db, before: Data, after: Data) {
  // Membres et plafonds.
  for (const m of after.members) {
    const old = before.members.find((x) => x.id === m.id);
    if (old && same(old, m)) continue;
    conn
      .prepare(
        "INSERT INTO members (id, name, role, monthly_income, idle_threshold, emergency_months) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, monthly_income = excluded.monthly_income, idle_threshold = excluded.idle_threshold, emergency_months = excluded.emergency_months",
      )
      .run(m.id, m.name, m.role, m.monthlyIncome, m.idleThreshold, m.emergencyMonths);
    conn.prepare("DELETE FROM budget_targets WHERE member_id = ?").run(m.id);
    for (const [category, amount] of Object.entries(m.budgetTargets ?? {})) {
      if (amount && amount > 0) conn.prepare("INSERT INTO budget_targets (member_id, category, amount) VALUES (?, ?, ?)").run(m.id, category, amount);
    }
  }

  // Comptes, propriétaires, relevés, biens.
  for (const a of after.accounts) {
    const old = before.accounts.find((x) => x.id === a.id);
    if (old && same(old, a)) continue;
    conn
      .prepare(
        "INSERT INTO accounts (id, name, institution, category, regulated_kind) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, institution = excluded.institution, category = excluded.category, regulated_kind = excluded.regulated_kind",
      )
      .run(a.id, a.name, a.institution, a.category, a.regulated ?? null);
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
  }
  // Les biens après tous les comptes : un bien peut pointer vers le crédit qui le finance.
  for (const a of after.accounts) {
    const old = before.accounts.find((x) => x.id === a.id);
    if (!old || !same(old.property, a.property)) writeProperty(conn, a, old?.property);
  }
  // Les biens qui référencent un compte supprimé sont mis à jour avant la suppression (voir applyAction).
  for (const a of before.accounts) if (!after.accounts.some((x) => x.id === a.id)) conn.prepare("DELETE FROM accounts WHERE id = ?").run(a.id);

  // Totaux de budget.
  const key = (b: Data["budgets"][number]) => `${b.memberId}|${b.month}`;
  for (const b of after.budgets) {
    const old = before.budgets.find((x) => key(x) === key(b));
    if (old && same(old.amounts, b.amounts)) continue;
    conn.prepare("DELETE FROM budget_entries WHERE member_id = ? AND month = ?").run(b.memberId, b.month);
    for (const [category, amount] of Object.entries(b.amounts)) {
      if (amount !== undefined) conn.prepare("INSERT INTO budget_entries (member_id, month, category, amount) VALUES (?, ?, ?, ?)").run(b.memberId, b.month, category, amount);
    }
  }
  for (const b of before.budgets) {
    if (!after.budgets.some((x) => key(x) === key(b))) conn.prepare("DELETE FROM budget_entries WHERE member_id = ? AND month = ?").run(b.memberId, b.month);
  }

  // Mouvements, abonnements, objectifs : listes d'éléments avec un id.
  syncList(conn, before.transactions, after.transactions, "transactions", (t) =>
    conn
      .prepare(
        "INSERT INTO transactions (id, member_id, date, amount, type, category, label) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, date = excluded.date, amount = excluded.amount, type = excluded.type, category = excluded.category, label = excluded.label",
      )
      .run(t.id, t.memberId, t.date, t.amount, t.type, t.category, t.label),
  );
  syncList(conn, before.subscriptions, after.subscriptions, "subscriptions", (s) =>
    conn
      .prepare(
        "INSERT INTO subscriptions (id, member_id, name, amount, frequency, category, debit_day) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, name = excluded.name, amount = excluded.amount, frequency = excluded.frequency, category = excluded.category, debit_day = excluded.debit_day",
      )
      .run(s.id, s.memberId, s.name, s.amount, s.frequency, s.category, s.day ?? null),
  );
  syncList(conn, before.goals, after.goals, "goals", (g) =>
    conn
      .prepare(
        "INSERT INTO goals (id, member_id, name, target, saved, account_id, deadline) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, name = excluded.name, target = excluded.target, saved = excluded.saved, account_id = excluded.account_id, deadline = excluded.deadline",
      )
      .run(g.id, g.memberId, g.name, g.target, g.saved, g.accountId ?? null, g.deadline ?? null),
  );

  // Membres supprimés en dernier (rien ne les supprime aujourd'hui, mais la base suit).
  for (const m of before.members) if (!after.members.some((x) => x.id === m.id)) conn.prepare("DELETE FROM members WHERE id = ?").run(m.id);
}

function syncList<T extends { id: string }>(conn: Db, before: T[], after: T[], table: string, write: (item: T) => void) {
  for (const item of after) {
    const old = before.find((x) => x.id === item.id);
    if (!old || !same(old, item)) write(item);
  }
  for (const item of before) if (!after.some((x) => x.id === item.id)) conn.prepare(`DELETE FROM ${table} WHERE id = ?`).run(item.id);
}

function writeProperty(conn: Db, a: Account, old: PropertyDetails | undefined) {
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
      p.loanAccountId ?? null,
    );
  if (p.estimate && !same(p.estimate, old?.estimate)) {
    const e = p.estimate;
    conn
      .prepare("INSERT INTO property_estimates (account_id, month, price_m2, low, mid, high, ref_year, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(a.id, e.date, e.pricePerM2, e.low, e.mid, e.high, e.year, e.source);
  }
}

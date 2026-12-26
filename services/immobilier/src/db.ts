// Base SQLite du service immobilier : détails des biens et historique des estimations.

import type { CommunePrice } from "@cf/domain/estimation";
import type { Property, PropertyDetails, PropertyEstimate } from "@cf/domain/types";
import { dataFile } from "@cf/service-kit";
import { getMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import { MIGRATIONS } from "./migrations";

export { getMeta, setMeta, type Db };

export const openDb = (file = process.env.CF_IMMOBILIER_DB ?? dataFile("immobilier.db")): Db => openDatabase(file, MIGRATIONS);

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

export function loadProperties(conn: Db): Property[] {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];
  const estimates = all("SELECT * FROM property_estimates ORDER BY month");
  return all("SELECT * FROM properties ORDER BY rowid").map((r) => {
    const history = estimates
      .filter((e) => e.account_id === r.account_id)
      .map((e): PropertyEstimate => ({ date: String(e.month), pricePerM2: Number(e.price_m2), low: Number(e.low), mid: Number(e.mid), high: Number(e.high), year: Number(e.ref_year), source: String(e.source) }));
    return {
      accountId: String(r.account_id),
      kind: r.kind as PropertyDetails["kind"],
      communeCode: (r.commune_code as string | null) ?? undefined,
      communeName: String(r.commune_name),
      commune: r.commune_snapshot ? (JSON.parse(String(r.commune_snapshot)) as CommunePrice) : undefined,
      surface: Number(r.surface),
      rooms: num(r.rooms),
      condition: r.condition as PropertyDetails["condition"],
      outdoor: Boolean(r.has_outdoor),
      poorEnergy: Boolean(r.poor_energy),
      manualPricePerM2: num(r.manual_price_m2),
      purchasePrice: num(r.purchase_price),
      purchaseYear: num(r.purchase_year),
      loanAccountId: (r.loan_account_id as string | null) ?? undefined,
      estimates: history.length ? history : undefined,
    };
  });
}

export const findProperty = (conn: Db, accountId: string) => loadProperties(conn).find((p) => p.accountId === accountId);

/** Enregistre les détails d'un bien et les estimations qu'il porte. Celles déjà en base restent. */
export function writeProperty(conn: Db, p: Property) {
  conn
    .prepare(
      `INSERT INTO properties (account_id, kind, commune_code, commune_name, commune_snapshot, surface, rooms, condition, has_outdoor, poor_energy, manual_price_m2, purchase_price, purchase_year, loan_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET kind = excluded.kind, commune_code = excluded.commune_code, commune_name = excluded.commune_name, commune_snapshot = excluded.commune_snapshot,
         surface = excluded.surface, rooms = excluded.rooms, condition = excluded.condition, has_outdoor = excluded.has_outdoor, poor_energy = excluded.poor_energy,
         manual_price_m2 = excluded.manual_price_m2, purchase_price = excluded.purchase_price, purchase_year = excluded.purchase_year, loan_account_id = excluded.loan_account_id`,
    )
    .run(
      p.accountId,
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
  for (const e of p.estimates ?? []) writeEstimate(conn, p.accountId, e);
}

export function writeEstimate(conn: Db, accountId: string, e: PropertyEstimate) {
  conn
    .prepare(
      `INSERT INTO property_estimates (account_id, month, price_m2, low, mid, high, ref_year, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, month) DO UPDATE SET price_m2 = excluded.price_m2, low = excluded.low, mid = excluded.mid, high = excluded.high,
         ref_year = excluded.ref_year, source = excluded.source, computed_at = datetime('now')`,
    )
    .run(accountId, e.date, e.pricePerM2, e.low, e.mid, e.high, e.year, e.source);
}

/** Un compte n'existe plus : son bien disparaît, et plus aucun bien n'est financé par lui. */
export function forgetAccount(conn: Db, accountId: string) {
  conn.transaction(() => {
    conn.prepare("DELETE FROM properties WHERE account_id = ?").run(accountId);
    conn.prepare("UPDATE properties SET loan_account_id = NULL WHERE loan_account_id = ?").run(accountId);
  })();
}

export const clearProperties = (conn: Db) => conn.prepare("DELETE FROM properties").run();

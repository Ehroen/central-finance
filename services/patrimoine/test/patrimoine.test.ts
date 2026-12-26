// Tests du service patrimoine sans HTTP : reprise, droits, actions.
import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import type { Action } from "@cf/domain/actions";
import { SEED_DATA } from "@cf/domain/seed";
import type { Account } from "@cf/domain/types";
import { openDb } from "../src/db";
import { MIGRATIONS } from "../src/migrations";
import { Patrimoine } from "../src/service";

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };

const plain = (v: unknown) => JSON.parse(JSON.stringify(v));
const withoutProperty = ({ property: _property, ...account }: Account) => account; // eslint-disable-line @typescript-eslint/no-unused-vars

/** Un service qui contient les données de démonstration. */
async function demoService() {
  const p = new Patrimoine(openDb(":memory:"), async () => null, async () => {});
  await p.run(admin, { type: "resetDemo" });
  return p;
}

test("premier lancement sans ancienne base : aucun compte", async () => {
  const p = new Patrimoine(openDb(":memory:"), async () => ({ accounts: [], demo: false }), async () => {});
  assert.deepEqual(await p.snapshot(admin), { accounts: [], demo: false });
});

test("données de démonstration relues à l'identique, puis effacées", async () => {
  const p = await demoService();
  const { accounts, demo } = await p.snapshot(admin);
  assert.equal(demo, true);
  assert.deepEqual(plain(accounts), plain(SEED_DATA.accounts.map(withoutProperty)), "les biens, eux, sont chez immobilier");
  await assert.rejects(p.run(anne, { type: "startEmpty", memberId: "anne" }), /administrateur/);
  await p.run(admin, { type: "startEmpty", memberId: "matthieu" });
  assert.deepEqual(await p.snapshot(admin), { accounts: [], demo: false });
});

test("reprise des comptes de l'ancienne base", async () => {
  const legacy = [{ ...SEED_DATA.accounts[0], name: "Repris" }];
  const p = new Patrimoine(openDb(":memory:"), async () => ({ accounts: legacy, demo: false }), async () => {});
  const { accounts, demo } = await p.snapshot(admin);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].name, "Repris");
  assert.equal(demo, false);
  // Le bien de ce compte attend le service immobilier ; son crédit n'a pas été repris.
  const { loanAccountId: _loan, ...property } = SEED_DATA.accounts[0].property!; // eslint-disable-line @typescript-eslint/no-unused-vars
  assert.deepEqual(plain(await p.legacyProperties()), { properties: [plain({ ...property, accountId: "rp" })] });
});

test("migration : les biens déjà saisis sont mis de côté avec tout leur historique", () => {
  const conn = new Database(":memory:");
  conn.pragma("foreign_keys = ON");
  conn.exec(MIGRATIONS[0].sql);
  const commune = { code: "69123", name: "Lyon", departement: "69", pricePerM2: null, year: 2025, sales: 3, evolution2021: -3.5, departementPricePerM2: 3600 };
  conn.exec(`INSERT INTO accounts (id, name, category) VALUES ('a', 'Appartement', 'immobilier'), ('b', 'Maison', 'immobilier'), ('c', 'Crédit', 'credit');
    INSERT INTO account_owners VALUES ('a', 'anne', 1);
    INSERT INTO properties VALUES ('a', 'appartement', '69123', 'Lyon', '${JSON.stringify(commune)}', 60, 3, 'correct', 1, 0, NULL, 180000, 2019, 'c');
    INSERT INTO properties VALUES ('b', 'maison', NULL, 'Gif', NULL, 90.5, NULL, 'renove', 0, 1, 4000, NULL, NULL, NULL);
    INSERT INTO property_estimates (account_id, month, price_m2, low, mid, high, ref_year, source) VALUES ('a', '2026-11-01', 3000, 1, 2, 3, 2025, 'X'), ('a', '2026-12-01', 3100, 4, 5, 6, 2025, 'Y');`);
  conn.transaction(() => conn.exec(MIGRATIONS[1].sql))();
  const kept = conn.prepare("SELECT property FROM legacy_properties ORDER BY account_id").all() as { property: string }[];
  assert.deepEqual(kept.map((r) => JSON.parse(r.property)), [
    {
      kind: "appartement", communeCode: "69123", communeName: "Lyon", commune, surface: 60, rooms: 3, condition: "correct", outdoor: true, poorEnergy: false,
      manualPricePerM2: null, purchasePrice: 180000, purchaseYear: 2019, loanAccountId: "c",
      estimates: [
        { date: "2026-11-01", pricePerM2: 3000, low: 1, mid: 2, high: 3, year: 2025, source: "X" },
        { date: "2026-12-01", pricePerM2: 3100, low: 4, mid: 5, high: 6, year: 2025, source: "Y" },
      ],
    },
    { kind: "maison", communeCode: null, communeName: "Gif", commune: null, surface: 90.5, rooms: null, condition: "renove", outdoor: false, poorEnergy: true, manualPricePerM2: 4000, purchasePrice: null, purchaseYear: null, loanAccountId: null, estimates: [] },
  ]);
  const tables = (conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
  assert.ok(!tables.includes("properties") && !tables.includes("property_estimates"));
  assert.equal(conn.prepare("SELECT COUNT(*) AS n FROM accounts").pluck().get(), 3);
  conn.prepare("DELETE FROM accounts WHERE id = 'a'").run();
  assert.equal(conn.prepare("SELECT COUNT(*) FROM legacy_properties").pluck().get(), 1, "un compte supprimé emporte ce qui était mis de côté");
});

test("un membre ne peut pas s'approprier le compte d'un autre en reprenant son identifiant", async () => {
  const p = await demoService();
  const before = (await p.snapshot(admin)).accounts;
  const steal: Action = { type: "addAccount", account: { id: "cc-matthieu", name: "Volé", institution: "B", category: "courant", owners: [{ memberId: "anne", share: 1 }] }, openingBalance: 0, date: "2026-12-01" };
  await assert.rejects(p.run(anne, steal), { status: 409 });
  await p.run(anne, { type: "updateAccount", accountId: "cc-anne", patch: { id: "cc-matthieu", name: "Le mien", statements: [] } } as unknown as Action);
  const after = (await p.snapshot(admin)).accounts;
  assert.deepEqual(after, before.map((a) => (a.id === "cc-anne" ? { ...a, name: "Le mien" } : a)));
});

test("un membre ne voit et ne modifie que ses comptes", async () => {
  const p = await demoService();
  const mine = (await p.snapshot(anne)).accounts;
  assert.ok(mine.length > 0 && mine.every((a) => a.owners.some((o) => o.memberId === "anne")));
  const other = SEED_DATA.accounts.find((a) => !a.owners.some((o) => o.memberId === "anne"))!;
  await assert.rejects(p.run(anne, { type: "saveStatements", date: "2027-01-01", entries: [{ accountId: other.id, balance: 1 }] }), /autre membre/);
  await assert.rejects(p.run(anne, { type: "resetDemo" }), /administrateur/);
  await p.run(anne, { type: "saveStatements", date: "2027-01-01", entries: [{ accountId: mine[0].id, balance: 42 }] });
  const after = (await p.snapshot(admin)).accounts.find((a) => a.id === mine[0].id)!;
  assert.deepEqual(after.statements.at(-1), { date: "2027-01-01", balance: 42 });
});

test("ajout, modification, suppression d'un compte", async () => {
  const p = await demoService();
  await p.run(admin, { type: "addAccount", account: { id: "t", name: "Test", institution: "B", category: "livret", owners: [{ memberId: "anne", share: 1 }] }, openingBalance: 10, date: "2026-12-01" });
  await p.run(admin, { type: "updateAccount", accountId: "t", patch: { name: "Test 2" } });
  assert.equal((await p.snapshot(admin)).accounts.find((a) => a.id === "t")?.name, "Test 2");
  await p.run(admin, { type: "deleteAccount", accountId: "t" });
  assert.equal((await p.snapshot(admin)).accounts.some((a) => a.id === "t"), false);
});

test("supprimer un compte détache d'abord ses objectifs", async () => {
  const detached: string[] = [];
  let down = false;
  const p = new Patrimoine(openDb(":memory:"), async () => null, async (id) => {
    if (down) throw new Error("budget arrêté");
    detached.push(id);
  });
  await p.run(admin, { type: "resetDemo" });
  const other = SEED_DATA.accounts.find((a) => !a.owners.some((o) => o.memberId === "anne"))!.id;
  const mine = (await p.snapshot(anne)).accounts[0].id;
  const exists = async (id: string) => (await p.snapshot(admin)).accounts.some((a) => a.id === id);

  await assert.rejects(p.run(anne, { type: "deleteAccount", accountId: other }), { status: 403 });
  await p.run(anne, { type: "deleteAccount", accountId: "inconnu" });
  assert.deepEqual(detached, [], "ni pour le compte d'un autre, ni pour un compte inconnu");

  down = true;
  await assert.rejects(p.run(anne, { type: "deleteAccount", accountId: mine }), { status: 503 });
  assert.equal(await exists(mine), true, "budget ne répond pas : rien n'est supprimé");
  down = false;
  await p.run(anne, { type: "deleteAccount", accountId: mine });
  assert.deepEqual(detached, [mine]);
  assert.equal(await exists(mine), false);
});

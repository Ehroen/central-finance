// Tests du service patrimoine sans HTTP : reprise, droits, actions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_DATA } from "@cf/domain/seed";
import { openDb } from "../src/db";
import { Patrimoine } from "../src/service";

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };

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
  assert.deepEqual(JSON.parse(JSON.stringify(accounts)), JSON.parse(JSON.stringify(SEED_DATA.accounts)));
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

// Tests du service budget sans HTTP : reprise, droits, actions.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Action } from "@cf/domain/actions";
import { SEED_DATA } from "@cf/domain/seed";
import type { BudgetData } from "@cf/domain/types";
import { EMPTY, openDb } from "../src/db";
import { applyToBudget, assertCanWrite } from "../src/domain";
import { Budget, type LegacySource } from "../src/service";

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));

const movement = { id: "x", date: "2026-12-20", amount: 5, type: "depense" as const, category: "autres" as const, label: "Test" };
const goal = { id: "objectif-x", name: "Test", target: 100, saved: 0 };
const sub = { id: "abo-x", name: "Test", amount: 5, frequency: "mensuel" as const, category: "autre" as const };

const nothing: LegacySource = async () => ({ budget: EMPTY, demo: false, members: [] });

/** Un service qui contient les données de démonstration. */
async function demoService() {
  const b = new Budget(openDb(":memory:"), nothing);
  await b.run(admin, { type: "resetDemo" });
  return b;
}

test("premier lancement sans ancienne base : rien", async () => {
  assert.deepEqual(await new Budget(openDb(":memory:"), nothing).snapshot(admin), EMPTY);
});

test("reprise : tout ce qui a été saisi est repris, une seule fois", async () => {
  const conn = openDb(":memory:");
  const old: BudgetData = {
    targets: { anne: { loisirs: 80 } },
    budgets: [{ memberId: "anne", month: "2026-12-01", amounts: { loisirs: 12.5, autres: 3 } }],
    // Un membre disparu depuis : ses saisies sont gardées quand même.
    transactions: [{ ...movement, memberId: "anne" }, { ...movement, id: "y", memberId: "parti", type: "revenu", category: "prime" }],
    subscriptions: [{ ...sub, memberId: "anne", day: 3 }],
    goals: [{ ...goal, memberId: "anne", accountId: "c1", deadline: "2027-09-01" }],
  };
  assert.deepEqual(plain(await new Budget(conn, async () => ({ budget: old, demo: false, members: ["anne"] })).snapshot(admin)), plain(old));
  const again = new Budget(conn, () => Promise.reject(new Error("déjà repris")));
  assert.deepEqual(plain(await again.snapshot(admin)), plain(old));
});

test("reprise : la démonstration ne revient pas dans un vrai foyer", async () => {
  const budget = applyToBudget(EMPTY, { type: "resetDemo" });
  const members = SEED_DATA.members.map((m) => m.id);
  const kept = await new Budget(openDb(":memory:"), async () => ({ budget, demo: true, members })).snapshot(admin);
  assert.equal(kept.transactions.length, SEED_DATA.transactions.length);
  assert.deepEqual(await new Budget(openDb(":memory:"), async () => ({ budget, demo: true, members: ["membre-1"] })).snapshot(admin), EMPTY);
});

test("reprise impossible : erreur claire, puis nouvel essai", async () => {
  let down = true;
  const b = new Budget(openDb(":memory:"), async () => {
    if (down) throw new Error("noyau arrêté");
    return { budget: { ...EMPTY, goals: [{ ...goal, memberId: "anne" }] }, demo: false, members: ["anne"] };
  });
  await assert.rejects(b.snapshot(admin), { status: 503 });
  await assert.rejects(b.run(admin, { type: "deleteGoal", id: "objectif-x" }), { status: 503 });
  down = false;
  assert.equal((await b.snapshot(admin)).goals.length, 1);
});

test("données de démonstration relues à l'identique, puis effacées", async () => {
  const b = await demoService();
  const d = await b.snapshot(admin);
  assert.deepEqual(d.targets, { matthieu: SEED_DATA.members[0].budgetTargets, anne: SEED_DATA.members[1].budgetTargets });
  assert.deepEqual(plain(byId(d.transactions)), plain(byId(SEED_DATA.transactions)));
  assert.deepEqual(plain(byId(d.subscriptions)), plain(byId(SEED_DATA.subscriptions)));
  assert.deepEqual(plain(byId(d.goals)), plain(byId(SEED_DATA.goals)));
  assert.equal(d.budgets.length, SEED_DATA.budgets.length);
  await b.run(admin, { type: "startEmpty", memberId: "matthieu" });
  assert.deepEqual(await b.snapshot(admin), EMPTY);
});

test("un membre ne voit que ses données", async () => {
  const b = await demoService();
  const seen = await b.snapshot(anne);
  for (const list of [seen.budgets, seen.transactions, seen.subscriptions, seen.goals]) {
    assert.ok(list.length > 0 && list.every((x) => x.memberId === "anne"));
  }
  assert.deepEqual(Object.keys(seen.targets), ["anne"]);
  assert.deepEqual(await b.snapshot({ memberId: null, role: "membre" }), EMPTY);
});

test("un membre ne modifie pas les données d'un autre", () => {
  const demo = applyToBudget(EMPTY, { type: "resetDemo" });
  const refused: Action[] = [
    { type: "setBudgetAmount", memberId: "matthieu", month: "2026-12-01", category: "autres", amount: 1 },
    { type: "copyBudget", memberId: "matthieu", fromMonth: "2026-11-01", toMonth: "2026-12-01" },
    { type: "clearBudget", memberId: "matthieu", month: "2026-11-01" },
    { type: "setBudgetTarget", memberId: "matthieu", category: "autres", amount: 1 },
    { type: "saveSubscription", sub: { ...sub, memberId: "matthieu" } },
    // Reprendre l'abonnement d'un autre en le mettant à son nom.
    { type: "saveSubscription", sub: { ...sub, id: "s1", memberId: "anne" } },
    { type: "deleteSubscription", id: "s1" },
    { type: "addTransaction", transaction: { ...movement, memberId: "matthieu" } },
    // Écraser le mouvement d'un autre en reprenant son identifiant.
    { type: "addTransaction", transaction: { ...movement, id: "t1", memberId: "anne" } },
    { type: "deleteTransaction", id: "t1" },
    { type: "saveGoal", goal: { ...goal, memberId: "matthieu" } },
    { type: "saveGoal", goal: { ...goal, id: "g1", memberId: "anne" } },
    { type: "deleteGoal", id: "g1" },
    { type: "resetDemo" },
    { type: "startEmpty", memberId: "anne" },
    { type: "importData", data: SEED_DATA },
  ];
  for (const action of refused) {
    assert.throws(() => assertCanWrite(demo, anne, action), { status: 403 }, JSON.stringify(action).slice(0, 80));
    assert.doesNotThrow(() => assertCanWrite(demo, admin, action));
  }
  const allowed: Action[] = [
    { type: "addTransaction", transaction: { ...movement, memberId: "anne" } },
    { type: "saveGoal", goal: { ...goal, memberId: "anne" } },
    { type: "deleteSubscription", id: "s9" },
  ];
  for (const action of allowed) assert.doesNotThrow(() => assertCanWrite(demo, anne, action));
  assert.throws(() => assertCanWrite(demo, admin, { type: "updateAccount", accountId: "rp", patch: {} }), { status: 400 });
  // Détacher les objectifs des autres en prétendant supprimer un compte.
  assert.throws(() => assertCanWrite(demo, anne, { type: "deleteAccount", accountId: "la-anne" }), { status: 400 });
});

test("une action refusée n'écrit rien", async () => {
  const b = await demoService();
  const before = plain(await b.snapshot(admin));
  await assert.rejects(b.run(anne, { type: "deleteGoal", id: "g1" }), { status: 403 });
  assert.deepEqual(plain(await b.snapshot(admin)), before);
});

test("les modifications sont enregistrées et relues", async () => {
  const b = await demoService();
  await b.run(anne, { type: "addTransaction", transaction: { ...movement, memberId: "anne" } });
  await b.run(admin, { type: "setBudgetTarget", memberId: "henri", category: "loisirs", amount: 80 });
  await b.run(anne, { type: "saveSubscription", sub: { ...sub, memberId: "anne", day: 3 } });
  const d = await b.snapshot(admin);
  assert.deepEqual(d.transactions.find((t) => t.id === "x"), { ...movement, memberId: "anne" });
  assert.deepEqual(d.targets.henri, { loisirs: 80 });
  assert.deepEqual(d.targets.anne, SEED_DATA.members[1].budgetTargets, "les plafonds des autres restent");
  assert.equal(d.subscriptions.find((s) => s.id === "abo-x")!.day, 3);
  await b.run(admin, { type: "setBudgetTarget", memberId: "henri", category: "loisirs", amount: null });
  assert.equal((await b.snapshot(admin)).targets.henri, undefined);
});

test("compte supprimé : seuls ses objectifs sont détachés", async () => {
  const b = await demoService();
  await b.run(anne, { type: "saveGoal", goal: { ...goal, memberId: "anne", accountId: "la-anne" } });
  await b.run(admin, { type: "saveGoal", goal: { ...goal, id: "autre", memberId: "henri", accountId: "cc-henri" } });
  for (let i = 0; i < 2; i++) await b.accountDeleted("la-anne");
  const { goals } = await b.snapshot(admin);
  assert.deepEqual(goals.find((g) => g.id === "objectif-x"), { ...goal, memberId: "anne", accountId: undefined, deadline: undefined });
  assert.equal(goals.find((g) => g.id === "autre")!.accountId, "cc-henri");
});

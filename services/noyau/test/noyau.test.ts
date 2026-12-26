// Tests du noyau sans HTTP : base en mémoire, droits, recherche, prix immobiliers.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Action } from "@cf/domain/actions";
import { SEED_DATA } from "@cf/domain/seed";
import Database from "better-sqlite3";
import { MIGRATIONS } from "../src/migrations";

// La base est ouverte au premier appel : on choisit la mémoire avant de charger le module.
process.env.CENTRAL_FINANCE_DB = ":memory:";
const { getMeta, loadLegacyAccounts, loadSlice, runAction } = await import("../src/db");
const { assertCanWrite, visibleSlice } = await import("../src/domain");
const { parseSynthese } = await import("../src/dvf");
const { searchKnowledge } = await import("../src/assistant");

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));

test("premier lancement : données de démonstration, relues à l'identique", () => {
  const d = loadSlice();
  assert.equal(getMeta("demo"), "1");
  assert.deepEqual(d.accounts, [], "les comptes appartiennent au service patrimoine");
  assert.deepEqual(loadLegacyAccounts(), []);
  assert.deepEqual(plain(byId(d.members)), plain(byId(SEED_DATA.members)));
  assert.deepEqual(plain(byId(d.transactions)), plain(byId(SEED_DATA.transactions)));
  assert.deepEqual(plain(byId(d.subscriptions)), plain(byId(SEED_DATA.subscriptions)));
  assert.deepEqual(plain(byId(d.goals)), plain(byId(SEED_DATA.goals)));
  assert.equal(d.budgets.length, SEED_DATA.budgets.length);
});

test("un membre ne voit que ses données, et des autres seulement le prénom", () => {
  const seen = visibleSlice(loadSlice(), anne);
  for (const list of [seen.budgets, seen.transactions, seen.subscriptions, seen.goals]) {
    assert.ok(list.length > 0 && list.every((x) => x.memberId === "anne"));
  }
  assert.equal(seen.members.length, SEED_DATA.members.length);
  for (const m of seen.members.filter((x) => x.id !== "anne")) {
    assert.equal(m.monthlyIncome, 0);
    assert.equal(m.budgetTargets, undefined);
  }
  assert.equal(seen.members.find((m) => m.id === "anne")!.monthlyIncome, 3600);
  assert.equal(visibleSlice(loadSlice(), admin).transactions.length, SEED_DATA.transactions.length);
});

const movement = { id: "x", date: "2026-12-20", amount: 5, type: "depense" as const, category: "autres" as const, label: "Test" };
const goal = { id: "objectif-x", name: "Test", target: 100, saved: 0 };
const sub = { id: "abo-x", name: "Test", amount: 5, frequency: "mensuel" as const, category: "autre" as const };

test("un membre ne modifie pas les données d'un autre", () => {
  const refused: Action[] = [
    { type: "updateMember", memberId: "matthieu", patch: { monthlyIncome: 1 } },
    { type: "updateMember", memberId: "anne", patch: { role: "admin" } },
    { type: "addMember", id: "z", name: "Z" },
    { type: "setBudgetAmount", memberId: "matthieu", month: "2026-12-01", category: "autres", amount: 1 },
    { type: "copyBudget", memberId: "matthieu", fromMonth: "2026-11-01", toMonth: "2026-12-01" },
    { type: "clearBudget", memberId: "matthieu", month: "2026-11-01" },
    { type: "setBudgetTarget", memberId: "matthieu", category: "autres", amount: 1 },
    { type: "saveSubscription", sub: { ...sub, memberId: "matthieu" } },
    // Reprendre l'abonnement d'un autre en le mettant à son nom.
    { type: "saveSubscription", sub: { ...sub, id: "s1", memberId: "anne" } },
    { type: "deleteSubscription", id: "s1" },
    { type: "addTransaction", transaction: { ...movement, memberId: "matthieu" } },
    { type: "deleteTransaction", id: "t1" },
    { type: "saveGoal", goal: { ...goal, memberId: "matthieu" } },
    { type: "saveGoal", goal: { ...goal, id: "g1", memberId: "anne" } },
    { type: "deleteGoal", id: "g1" },
    { type: "resetDemo" },
    { type: "importData", data: SEED_DATA },
  ];
  for (const action of refused) {
    assert.throws(() => assertCanWrite(loadSlice(), anne, action), { status: 403 }, JSON.stringify(action).slice(0, 80));
    assert.doesNotThrow(() => assertCanWrite(loadSlice(), admin, action));
  }
  const allowed: Action[] = [
    { type: "updateMember", memberId: "anne", patch: { monthlyIncome: 3700 } },
    { type: "addTransaction", transaction: { ...movement, memberId: "anne" } },
    { type: "saveGoal", goal: { ...goal, memberId: "anne" } },
    { type: "deleteSubscription", id: "s9" },
  ];
  for (const action of allowed) assert.doesNotThrow(() => assertCanWrite(loadSlice(), anne, action));
  assert.throws(() => assertCanWrite(loadSlice(), admin, { type: "updateAccount", accountId: "rp", patch: {} }), { status: 400 });
});

test("une action refusée n'écrit rien", () => {
  const before = plain(loadSlice());
  assert.throws(() => runAction({ type: "deleteGoal", id: "g1" }, (d) => assertCanWrite(d, anne, { type: "deleteGoal", id: "g1" })));
  assert.deepEqual(plain(loadSlice()), before);
});

test("les modifications sont enregistrées et relues", () => {
  runAction({ type: "addTransaction", transaction: { ...movement, memberId: "anne" } });
  runAction({ type: "setBudgetTarget", memberId: "henri", category: "loisirs", amount: 80 });
  runAction({ type: "saveSubscription", sub: { ...sub, memberId: "anne", day: 3 } });
  const d = loadSlice();
  assert.deepEqual(d.transactions.find((t) => t.id === "x"), { ...movement, memberId: "anne" });
  assert.deepEqual(d.members.find((m) => m.id === "henri")!.budgetTargets, { loisirs: 80 });
  assert.equal(d.subscriptions.find((s) => s.id === "abo-x")!.day, 3);
  assert.equal(getMeta("demo"), "0");
});

test("un objectif peut suivre un compte du service patrimoine", () => {
  runAction({ type: "saveGoal", goal: { ...goal, memberId: "anne", accountId: "la-anne" } });
  assert.equal(loadSlice().goals.find((g) => g.id === "objectif-x")!.accountId, "la-anne");
  runAction({ type: "deleteAccount", accountId: "la-anne" });
  assert.equal(loadSlice().goals.find((g) => g.id === "objectif-x")!.accountId, undefined);
});

test("migration 2 : les objectifs d'une base existante sont gardés", () => {
  const old = new Database(":memory:");
  old.pragma("foreign_keys = ON");
  old.exec(MIGRATIONS[0].sql);
  old.exec("INSERT INTO members (id, name) VALUES ('anne', 'Anne'); INSERT INTO accounts (id, name, category) VALUES ('c1', 'Livret', 'livret')");
  old.exec("INSERT INTO goals VALUES ('g1', 'anne', 'Cuisine', 12000, 4800, 'c1', '2027-09-01'), ('g2', 'anne', 'Vélo', 900, 0, NULL, NULL)");
  const before = old.prepare("SELECT * FROM goals").all();
  old.transaction(() => old.exec(MIGRATIONS[1].sql))();
  assert.deepEqual(old.prepare("SELECT * FROM goals").all(), before);
});

test("retour aux données de démonstration", () => {
  runAction({ type: "resetDemo" });
  assert.equal(getMeta("demo"), "1");
  assert.equal(loadSlice().transactions.length, SEED_DATA.transactions.length);
});

test("fiches d'aide : recherche sans accents, mots courants ignorés", () => {
  assert.ok(searchKnowledge("qu'est-ce que l'épargne de précaution ?").length > 0);
  assert.deepEqual(searchKnowledge("comment je fais pour"), []);
});

test("prix par commune : lecture du fichier CSV", () => {
  const csv = '﻿code_insee,commune,departement,annee_derniere,prix_m2_median_derniere_annee,ventes_derniere_annee,evolution_2021_pct,prix_m2_median_departement\r\n69034,"Caluire, et Cuire",69,2025,4100,250,-3.5,3600\r\n01002,Petit village,01,2025,,2,,2100\r\n';
  assert.deepEqual(parseSynthese(csv), [
    { code: "69034", name: "Caluire, et Cuire", departement: "69", pricePerM2: 4100, year: 2025, sales: 250, evolution2021: -3.5, departementPricePerM2: 3600 },
    { code: "01002", name: "Petit village", departement: "01", pricePerM2: null, year: 2025, sales: 2, evolution2021: null, departementPricePerM2: 2100 },
  ]);
  assert.throws(() => parseSynthese("a,b\n1,2"), /Colonnes inattendues/);
});

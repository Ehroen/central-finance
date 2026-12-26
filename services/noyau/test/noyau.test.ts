// Tests du noyau sans HTTP : reprise de l'ancienne base, recherche, prix immobiliers.
import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { MIGRATIONS } from "../src/migrations";

// La base est ouverte au premier appel : on choisit la mémoire avant de charger le module.
process.env.CENTRAL_FINANCE_DB = ":memory:";
const { getMeta, loadLegacyAccounts, loadLegacyBudget, loadLegacyMembers } = await import("../src/db");
const { parseSynthese } = await import("../src/dvf");
const { searchKnowledge } = await import("../src/assistant");

test("premier lancement : rien à reprendre", () => {
  assert.deepEqual(loadLegacyBudget(), { targets: {}, budgets: [], subscriptions: [], transactions: [], goals: [] });
  assert.deepEqual([loadLegacyAccounts(), loadLegacyMembers()], [[], []]);
  assert.notEqual(getMeta("demo"), "1");
});

test("migrations : une base existante garde tout", () => {
  const old = new Database(":memory:");
  old.pragma("foreign_keys = ON");
  old.exec(MIGRATIONS[0].sql);
  old.exec(`INSERT INTO members (id, name, role, monthly_income) VALUES ('matthieu', 'Matthieu', 'admin', 4321), ('anne', 'Anne', 'membre', 3600);
    INSERT INTO accounts (id, name, category) VALUES ('c1', 'Livret', 'livret');
    INSERT INTO budget_entries VALUES ('anne', '2026-12-01', 'loisirs', 12.5);
    INSERT INTO budget_targets VALUES ('anne', 'loisirs', 80);
    INSERT INTO transactions (id, member_id, date, amount, type, category, label) VALUES ('t2', 'anne', '2026-12-03', 5, 'depense', 'autres', 'B'), ('t1', 'anne', '2026-12-03', 6, 'revenu', 'prime', 'A');
    INSERT INTO subscriptions VALUES ('s1', 'anne', 'Yoga', 45, 'mensuel', 'sport', NULL);
    INSERT INTO goals VALUES ('g1', 'anne', 'Cuisine', 12000, 4800, 'c1', '2027-09-01'), ('g2', 'anne', 'Vélo', 900, 0, NULL, NULL);
    INSERT INTO assistant_log (member_id, question, answer) VALUES ('anne', 'Q', 'R');`);
  const tables = ["members", "accounts", "budget_entries", "budget_targets", "transactions", "subscriptions", "goals", "assistant_log"];
  const dump = () => tables.map((t) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
  const before = dump();
  for (const m of MIGRATIONS.slice(1)) old.transaction(() => old.exec(m.sql))();
  assert.deepEqual(dump(), before);
  assert.deepEqual(old.pragma("foreign_key_check"), []);
  assert.deepEqual(loadLegacyMembers(old).map((m) => [m.id, m.role, m.monthlyIncome]).sort(), [["anne", "membre", 3600], ["matthieu", "admin", 4321]]);
  assert.deepEqual(JSON.parse(JSON.stringify(loadLegacyBudget(old))), {
    targets: { anne: { loisirs: 80 } },
    budgets: [{ memberId: "anne", month: "2026-12-01", amounts: { loisirs: 12.5 } }],
    subscriptions: [{ id: "s1", memberId: "anne", name: "Yoga", amount: 45, frequency: "mensuel", category: "sport" }],
    transactions: [
      { id: "t2", memberId: "anne", date: "2026-12-03", amount: 5, type: "depense", category: "autres", label: "B" },
      { id: "t1", memberId: "anne", date: "2026-12-03", amount: 6, type: "revenu", category: "prime", label: "A" },
    ],
    goals: [
      { id: "g1", memberId: "anne", name: "Cuisine", target: 12000, saved: 4800, accountId: "c1", deadline: "2027-09-01" },
      { id: "g2", memberId: "anne", name: "Vélo", target: 900, saved: 0 },
    ],
  });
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

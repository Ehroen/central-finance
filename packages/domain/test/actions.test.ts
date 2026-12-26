// Tests de applyAction : un test par type d'action, puis normalizeData.
// La table CASES est typée sur toutes les actions : en ajouter une sans la tester
// fait échouer la vérification des types.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAction, normalizeData, type Action } from "../src/actions";
import { SEED_DATA } from "../src/seed";
import type { Data, Goal, Subscription, Transaction } from "../src/types";

const data = SEED_DATA;
const account = (d: Data, id: string) => d.accounts.find((a) => a.id === id);
const member = (d: Data, id: string) => d.members.find((m) => m.id === id);
const budget = (d: Data, memberId: string, month: string) => d.budgets.find((b) => b.memberId === memberId && b.month === month);

const sub: Subscription = { id: "abo-test", memberId: "anne", name: "Vélo", amount: 10, frequency: "mensuel", category: "autre", day: 4 };
const movement: Transaction = { id: "mvt-test", memberId: "anne", date: "2026-12-20", amount: 12.5, type: "depense", category: "loisirs", label: "Musée" };
const goal: Goal = { id: "objectif-test", memberId: "anne", name: "Vélo", target: 900, saved: 100 };

const CASES: Record<Action["type"], () => void> = {
  saveStatements: () => {
    const d = applyAction(data, { type: "saveStatements", date: "2027-01-01", entries: [{ accountId: "cc-anne", balance: 5000 }] });
    assert.deepEqual(account(d, "cc-anne")!.statements.at(-1), { date: "2027-01-01", balance: 5000 });
    assert.deepEqual(account(d, "cc-henri"), account(data, "cc-henri"), "les autres comptes ne bougent pas");
    // Corriger un mois déjà saisi remplace le relevé au lieu d'en ajouter un, et garde l'ordre des mois.
    const fixed = account(applyAction(data, { type: "saveStatements", date: "2026-06-01", entries: [{ accountId: "cc-anne", balance: 1 }] }), "cc-anne")!.statements;
    assert.equal(fixed.length, 13);
    assert.equal(fixed.find((s) => s.date === "2026-06-01")!.balance, 1);
    assert.deepEqual(fixed.map((s) => s.date), fixed.map((s) => s.date).sort());
  },
  addAccount: () => {
    const d = applyAction(data, {
      type: "addAccount",
      account: { id: "neuf", name: "Livret", institution: "B", category: "livret", owners: [{ memberId: "anne", share: 1 }] },
      openingBalance: 150,
      date: "2026-12-01",
    });
    assert.equal(d.accounts.length, data.accounts.length + 1);
    assert.deepEqual(account(d, "neuf")!.statements, [{ date: "2026-12-01", balance: 150 }]);
  },
  updateAccount: () => {
    const d = applyAction(data, { type: "updateAccount", accountId: "cc-anne", patch: { name: "Compte joint" } });
    assert.equal(account(d, "cc-anne")!.name, "Compte joint");
    assert.deepEqual(account(d, "cc-anne")!.statements, account(data, "cc-anne")!.statements);
  },
  deleteAccount: () => {
    const linked: Data = { ...data, goals: [{ ...goal, accountId: "credit-rp" }] };
    const d = applyAction(linked, { type: "deleteAccount", accountId: "credit-rp" });
    assert.equal(account(d, "credit-rp"), undefined);
    assert.equal(account(d, "rp")!.property!.loanAccountId, undefined, "le bien n'est plus relié au crédit supprimé");
    assert.equal(d.goals[0].accountId, undefined, "l'objectif n'est plus relié au compte supprimé");
  },
  saveProperty: () => {
    const estimates = [{ date: "2026-11-01", pricePerM2: 4000, low: 1, mid: 2, high: 3, year: 2025, source: "X" }];
    const before: Data = { ...data, accounts: data.accounts.map((a) => (a.id === "rp" ? { ...a, property: { ...a.property!, estimates } } : a)) };
    const property = { kind: "maison" as const, communeName: "Caluire-et-Cuire", surface: 130, condition: "renove" as const, outdoor: true, poorEnergy: false };
    const d = applyAction(before, { type: "saveProperty", accountId: "rp", property });
    assert.deepEqual(account(d, "rp")!.property, { ...property, estimates }, "les détails sont remplacés, l'historique des estimations reste");
    assert.deepEqual(account(d, "rp")!.statements, account(data, "rp")!.statements);
    assert.deepEqual(account(d, "locatif"), account(data, "locatif"));
  },
  updateMember: () => {
    const d = applyAction(data, { type: "updateMember", memberId: "anne", patch: { monthlyIncome: 3700 } });
    assert.equal(member(d, "anne")!.monthlyIncome, 3700);
    assert.equal(member(d, "anne")!.name, "Anne");
    assert.deepEqual(member(d, "henri"), member(data, "henri"));
  },
  addMember: () => {
    const d = applyAction(data, { type: "addMember", id: "zoe", name: "Zoé" });
    assert.deepEqual(member(d, "zoe"), { id: "zoe", name: "Zoé", role: "membre", monthlyIncome: 0, idleThreshold: 2000, emergencyMonths: 3 });
  },
  setBudgetAmount: () => {
    const d = applyAction(data, { type: "setBudgetAmount", memberId: "anne", month: "2026-12-01", category: "sante", amount: 99 });
    assert.equal(budget(d, "anne", "2026-12-01")!.amounts.sante, 99);
    assert.equal(budget(d, "anne", "2026-12-01")!.amounts.logement, 1180, "les autres catégories restent");
    const fresh = applyAction(data, { type: "setBudgetAmount", memberId: "henri", month: "2027-01-01", category: "sante", amount: 20 });
    assert.deepEqual(budget(fresh, "henri", "2027-01-01")!.amounts, { sante: 20 });
  },
  copyBudget: () => {
    const d = applyAction(data, { type: "copyBudget", memberId: "anne", fromMonth: "2026-12-01", toMonth: "2027-01-01" });
    assert.deepEqual(budget(d, "anne", "2027-01-01")!.amounts, budget(data, "anne", "2026-12-01")!.amounts);
    assert.equal(applyAction(data, { type: "copyBudget", memberId: "henri", fromMonth: "2026-12-01", toMonth: "2027-01-01" }), data, "rien à copier : rien ne change");
  },
  clearBudget: () => {
    const d = applyAction(data, { type: "clearBudget", memberId: "anne", month: "2026-12-01" });
    assert.equal(budget(d, "anne", "2026-12-01"), undefined);
    assert.equal(d.budgets.length, data.budgets.length - 1);
  },
  setBudgetTarget: () => {
    const d = applyAction(data, { type: "setBudgetTarget", memberId: "henri", category: "loisirs", amount: 80 });
    assert.deepEqual(member(d, "henri")!.budgetTargets, { loisirs: 80 });
    for (const amount of [null, 0]) {
      assert.deepEqual(member(applyAction(d, { type: "setBudgetTarget", memberId: "henri", category: "loisirs", amount }), "henri")!.budgetTargets, {});
    }
  },
  saveSubscription: () => {
    const added = applyAction(data, { type: "saveSubscription", sub });
    assert.deepEqual(added.subscriptions.at(-1), sub);
    const changed = applyAction(added, { type: "saveSubscription", sub: { ...sub, amount: 12 } });
    assert.equal(changed.subscriptions.length, added.subscriptions.length, "même identifiant : modifié, pas ajouté");
    assert.equal(changed.subscriptions.at(-1)!.amount, 12);
  },
  deleteSubscription: () => {
    const d = applyAction(data, { type: "deleteSubscription", id: "s1" });
    assert.equal(d.subscriptions.some((s) => s.id === "s1"), false);
    assert.equal(d.subscriptions.length, data.subscriptions.length - 1);
  },
  addTransaction: () => {
    assert.deepEqual(applyAction(data, { type: "addTransaction", transaction: movement }).transactions.at(-1), movement);
  },
  deleteTransaction: () => {
    const d = applyAction(data, { type: "deleteTransaction", id: "t1" });
    assert.equal(d.transactions.some((t) => t.id === "t1"), false);
    assert.equal(d.transactions.length, data.transactions.length - 1);
  },
  saveGoal: () => {
    const added = applyAction(data, { type: "saveGoal", goal });
    assert.deepEqual(added.goals.at(-1), goal);
    const changed = applyAction(added, { type: "saveGoal", goal: { ...goal, saved: 300 } });
    assert.equal(changed.goals.length, added.goals.length);
    assert.equal(changed.goals.at(-1)!.saved, 300);
  },
  deleteGoal: () => {
    assert.equal(applyAction(data, { type: "deleteGoal", id: "g1" }).goals.some((g) => g.id === "g1"), false);
  },
  resetDemo: () => {
    const changed = applyAction(data, { type: "deleteAccount", accountId: "cc-anne" });
    assert.deepEqual(applyAction(changed, { type: "resetDemo" }), SEED_DATA);
  },
  startEmpty: () => {
    const d = applyAction(data, { type: "startEmpty", memberId: "matthieu" });
    assert.deepEqual(d.members.map((m) => [m.id, m.monthlyIncome, m.budgetTargets]), [["matthieu", 4200, undefined]]);
    assert.deepEqual([d.accounts, d.budgets, d.subscriptions, d.transactions, d.goals], [[], [], [], [], []]);
  },
  importData: () => {
    const mine: Data = { members: [data.members[0]], accounts: [], budgets: [], subscriptions: [], transactions: [], goals: [] };
    assert.deepEqual(applyAction(data, { type: "importData", data: mine }), mine);
  },
};

for (const [type, run] of Object.entries(CASES)) test(`applyAction : ${type}`, run);

test("applyAction ne modifie jamais les données reçues", () => {
  const before = JSON.stringify(data);
  for (const run of Object.values(CASES)) run();
  assert.equal(JSON.stringify(data), before);
});

test("normalizeData : des données complètes ressortent identiques", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeData(data))), JSON.parse(JSON.stringify(data)));
});

test("normalizeData : une ancienne sauvegarde sans mouvements est complétée", () => {
  const old: Partial<Data> = {
    members: [{ id: "matthieu", name: "Matthieu", role: "admin", monthlyIncome: 4000, idleThreshold: 3000, emergencyMonths: 3 }],
    accounts: [],
    budgets: [
      { memberId: "matthieu", month: "2026-11-01", amounts: { logement: 1000 } },
      { memberId: "matthieu", month: "2026-12-01", amounts: { logement: 1000 } },
    ],
    subscriptions: [{ id: "s1", memberId: "matthieu", name: "Netflix", amount: 13.49, frequency: "mensuel", category: "streaming" }],
  };
  const d = normalizeData(old);
  assert.deepEqual(d.accounts, [], "une liste vide reste vide");
  assert.equal(d.members[0].monthlyIncome, 4000, "les valeurs saisies sont gardées");
  assert.deepEqual(d.members[0].budgetTargets, member(data, "matthieu")!.budgetTargets);
  assert.deepEqual(d.budgets.map((b) => b.month), ["2026-11-01"], "décembre est passé en mouvements détaillés : pas compté deux fois");
  assert.equal(d.transactions.length, data.transactions.length);
  assert.equal(d.subscriptions[0].day, 5);
});

test("normalizeData : la seule estimation d'une ancienne sauvegarde devient le début de l'historique", () => {
  const estimate = { date: "2026-11-01", pricePerM2: 4000, low: 1, mid: 2, high: 3, year: 2025, source: "X" };
  const flat = account(data, "locatif")!;
  const saved = { ...data, accounts: [{ ...flat, property: { ...flat.property!, estimate } }] };
  assert.deepEqual(normalizeData(saved).accounts[0].property, { ...flat.property!, estimates: [estimate] });
});

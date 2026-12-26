// Tests des calculs sur les données de démonstration. Les valeurs attendues sont
// calculées à la main à partir de seed.ts, pas recopiées depuis le résultat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cashflow, goalProgress, incomeFor, split, wheel } from "../src/budget";
import { estimate, toHistory } from "../src/estimation";
import { insights } from "../src/insights";
import { balanceAt, byCategory, latestMonth, memberLines, nextMonth, previousMonth, totals } from "../src/portfolio";
import { SEED_DATA as data } from "../src/seed";
import { withProperties, type Data } from "../src/types";

const DEC = "2026-12-01";
const EMPTY: Data = { members: [], accounts: [], budgets: [], subscriptions: [], transactions: [], goals: [] };

test("totals : patrimoine du foyer", () => {
  const t = totals(data, null);
  assert.equal(t.assets, 1_283_250);
  assert.equal(t.debts, -312_400);
  assert.equal(t.net, 970_850);
});

test("totals : un compte joint compte pour la part de chacun", () => {
  // Anne : moitié de la maison (310 000) et du crédit (−114 000), plus ses propres comptes.
  const t = totals(data, "anne");
  assert.equal(t.assets, 310_000 + 64_400 + 41_000 + 22_950 + 4_300);
  assert.equal(t.debts, -114_000);
  const sum = data.members.reduce((s, m) => s + totals(data, m.id).net, 0);
  assert.equal(sum, totals(data, null).net, "la somme des membres fait le foyer");
});

test("totals, byCategory et memberLines disent la même chose", () => {
  const net = totals(data, null).net;
  assert.equal(byCategory(data, null).reduce((s, c) => s + c.value, 0), net);
  assert.equal(memberLines(data).reduce((s, m) => s + m.net, 0), net);
});

test("calculs sur un foyer vide : des zéros, pas d'erreur", () => {
  assert.deepEqual(totals(EMPTY, null), { net: 0, assets: 0, debts: 0, monthDelta: 0, yearDelta: 0 });
  assert.deepEqual(wheel(EMPTY, null, DEC), { slices: [], income: 0, spent: 0, saved: 0 });
  assert.deepEqual(insights(EMPTY, null), []);
});

test("mois : dernier relevé, suivant, précédent, solde à une date", () => {
  assert.equal(latestMonth(data), DEC);
  assert.equal(nextMonth(DEC), "2027-01-01");
  assert.equal(previousMonth("2026-01-01"), "2025-12-01");
  const a = data.accounts.find((x) => x.id === "cc-matthieu")!;
  assert.equal(balanceAt(a, "2027-05-01"), 12_800, "sans relevé plus récent, le dernier connu");
  assert.equal(balanceAt(a, "2020-01-01"), 0);
});

test("wheel : la roue de décembre de Matthieu", () => {
  const w = wheel(data, "matthieu", DEC);
  const value = Object.fromEntries(w.slices.map((s) => [s.id, s.value]));
  assert.deepEqual(value, {
    logement: 1180, alimentation: 460, transport: 150, energie: 125, sante: 25,
    loisirs: 140, restaurants: 260, shopping: 340, voyages: 220, autres: 80,
    abonnements: 178, epargne: 1792,
  });
  assert.equal(w.income, 4950, "salaire et loyer saisis, pas le revenu habituel en plus");
  assert.equal(w.spent, 3158);
  assert.equal(w.spent + w.saved, w.income);
});

test("incomeFor : revenu habituel pour qui n'a rien saisi", () => {
  assert.deepEqual(incomeFor(data, "arthur", DEC), { total: 2300, entered: 0, declared: 2300 });
  assert.deepEqual(incomeFor(data, "matthieu", DEC), { total: 4950, entered: 4950, declared: 0 });
});

test("split et cashflow : parts du revenu et reste", () => {
  const s = split(data, "matthieu", DEC);
  assert.equal(s.besoins, 1180 + 460 + 150 + 125 + 25);
  assert.equal(s.envies, 140 + 260 + 340 + 220 + 80 + 178);
  assert.ok(Math.abs(s.ratios.besoins + s.ratios.envies + s.ratios.epargne - 1) < 1e-9);
  const c = cashflow(data, "matthieu", DEC);
  assert.ok(Math.abs(c.rest - (4950 - 2980 - 178.33)) < 0.01);
});

test("goalProgress : à la main, ou d'après le compte lié", () => {
  const g = data.goals.find((x) => x.id === "g1")!;
  const p = goalProgress(data, g);
  assert.equal(p.ratio, 0.4);
  assert.equal(p.monthsLeft, 7);
  assert.equal(p.remaining, 1800);
  assert.equal(goalProgress(data, { ...g, accountId: "cc-anne" }).saved, 4300);
});

test("insights : les pistes de Matthieu, de la plus à la moins importante", () => {
  const list = insights(data, "matthieu");
  assert.deepEqual(
    list.map((i) => i.id.replace("matthieu-", "")),
    ["plafond-alimentation", "plafond-restaurants", "plafond-shopping", "dort", "streaming", "plafond", "placer"],
  );
  const gain = (k: string) => list.find((i) => i.id === `matthieu-${k}`)!.yearlyGain;
  assert.equal(gain("dort"), Math.round(9800 * 0.017));
  assert.equal(gain("streaming"), Math.round((13.49 + 9.99) * 12));
});

test("insights : LEP à remplir, LEP possible, et chacun ses pistes", () => {
  const lep = insights(data, "henri").find((i) => i.id === "henri-lep")!;
  assert.equal(lep.yearlyGain, Math.round(4200 * (0.025 - 0.017)));
  assert.ok(insights(data, "marguerite").some((i) => i.id === "marguerite-lep-eligible"));
  assert.ok(insights(data, "anne").every((i) => i.memberId === "anne"));
  const all = data.members.reduce((n, m) => n + insights(data, m.id).length, 0);
  assert.equal(insights(data, null).length, all);
});

test("estimate : prix de la commune, du département, ou saisi à la main", () => {
  const flat = { surface: 50, condition: "correct" as const, outdoor: false, poorEnergy: false };
  const commune = { code: "69034", name: "Caluire", departement: "69", pricePerM2: 4000, year: 2025, sales: 100, evolution2021: null, departementPricePerM2: 3000 };
  assert.deepEqual(estimate(flat, { commune }), { basePricePerM2: 4000, pricePerM2: 4000, low: 180_000, mid: 200_000, high: 220_000, spread: 0.1, basis: "commune", year: 2025 });
  assert.equal(estimate({ ...flat, condition: "renove", outdoor: true }, { commune })!.pricePerM2, 4600);
  assert.equal(estimate(flat, { commune: { ...commune, pricePerM2: null } })!.basis, "departement");
  assert.equal(estimate(flat, { commune, manualPricePerM2: 5000 })!.mid, 250_000);
  assert.equal(estimate({ ...flat, surface: 0 }, { commune }), null);
  assert.equal(estimate(flat, {}), null);
});

test("estimation gardée dans l'historique, biens remis sur leurs comptes", () => {
  const flat = { kind: "appartement" as const, communeName: "Lyon", surface: 50, condition: "correct" as const, outdoor: false, poorEnergy: false };
  const kept = toHistory(estimate(flat, { manualPricePerM2: 5000, year: 2026 })!, DEC);
  assert.deepEqual(kept, { date: DEC, pricePerM2: 5000, low: 238_000, mid: 250_000, high: 263_000, year: 2026, source: "Prix au m² saisi" });
  const accounts = withProperties(data.accounts, [{ accountId: "locatif", ...flat, estimates: [kept] }, { accountId: "inconnu", ...flat }]);
  assert.deepEqual(accounts.find((a) => a.id === "locatif")!.property, { ...flat, estimates: [kept] });
  assert.equal(accounts.length, data.accounts.length);
});

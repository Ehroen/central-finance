// Tests du service conseil sans HTTP : taux et historique, seuils, pistes, droits.
import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_RULES, type RateChange, type Rules } from "@cf/domain/advice";
import { EMPTY_DATA } from "@cf/domain/actions";
import { SEED_DATA as data } from "@cf/domain/seed";
import type { Data } from "@cf/domain/types";
import { isPrivileged, type Caller } from "@cf/service-kit";
import { insights } from "../src/insights";
import { Conseil, openDb } from "../src/service";

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };

/** Le service face à la famille de démonstration ; chaque appelant reçoit ce que les vrais services lui donneraient. */
function setup(source: Data = data) {
  const world = { today: "2026-12-26", asked: [] as Caller[] };
  const conseil = new Conseil(openDb(":memory:"), {
    dataOf: async (caller) => {
      world.asked.push(caller);
      if (isPrivileged(caller)) return source;
      const mine = <T extends { memberId: string }>(list: T[]) => list.filter((x) => x.memberId === caller.memberId);
      return {
        accounts: source.accounts.filter((a) => a.owners.some((o) => o.memberId === caller.memberId)),
        members: source.members.map((m) => (m.id === caller.memberId ? m : { ...m, monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 0, budgetTargets: undefined })),
        budgets: mine(source.budgets), subscriptions: mine(source.subscriptions), transactions: mine(source.transactions), goals: mine(source.goals),
      };
    },
    today: () => world.today,
  });
  return { conseil, world };
}

const change = (from: string, livretA: number, over: Partial<RateChange["rates"]> = {}): RateChange => ({
  from,
  rates: { "livret-a": { rate: livretA, ceiling: 22950 }, ldds: { rate: livretA, ceiling: 12000 }, lep: { rate: livretA + 0.01, ceiling: 10000 }, ...over },
});

test("base neuve : les taux connus et les seuils d'origine", () => {
  const { current, history, rules } = setup().conseil.settings();
  assert.equal(current.from, "2026-08-01");
  assert.deepEqual(current.rates, { "livret-a": { rate: 0.017, ceiling: 22950 }, ldds: { rate: 0.017, ceiling: 12000 }, lep: { rate: 0.025, ceiling: 10000 } });
  assert.match(current.source!, /^https:/);
  assert.equal(history.length, 1);
  assert.deepEqual(rules, INITIAL_RULES);
});

test("un taux annoncé s'applique tout seul le jour venu ; l'historique reste", () => {
  const { conseil, world } = setup();
  const after = conseil.saveRates(admin, change("2027-02-01", 0.02));
  assert.equal(after.current.from, "2026-08-01", "pas encore");
  assert.deepEqual(after.history.map((h) => h.from), ["2026-08-01", "2027-02-01"]);
  world.today = "2027-02-01";
  assert.equal(conseil.settings().current.rates["livret-a"].rate, 0.02);

  conseil.saveRates(admin, change("2027-02-01", 0.021));
  assert.deepEqual(conseil.settings().history.map((h) => h.rates["livret-a"].rate), [0.017, 0.021], "même date : corrigé, pas ajouté");
  conseil.deleteRates(admin, "2027-02-01");
  assert.equal(conseil.settings().current.from, "2026-08-01");
});

test("il reste toujours un taux en vigueur", () => {
  const { conseil } = setup();
  conseil.saveRates(admin, change("2027-02-01", 0.02));
  assert.throws(() => conseil.deleteRates(admin, "2026-08-01"), { status: 400 });
  conseil.saveRates(admin, change("2026-02-01", 0.015));
  conseil.deleteRates(admin, "2026-08-01");
  assert.equal(conseil.settings().current.from, "2026-02-01");
});

test("saisies impossibles refusées, rien n'est enregistré", () => {
  const { conseil } = setup();
  const before = conseil.settings();
  const wrong = [null, {}, change("2027-02-31", 0.02), change("hier", 0.02), change("2027-02-01", 1.7), change("2027-02-01", -0.01), change("2027-02-01", 0.02, { lep: { rate: 0.02, ceiling: 0 } }), { from: "2027-02-01", rates: { "livret-a": { rate: 0.02, ceiling: 1 } } as RateChange["rates"] }];
  for (const input of wrong) assert.throws(() => conseil.saveRates(admin, input), { status: 400 }, JSON.stringify(input));
  for (const input of [null, {}, { inconnu: 3 }, { wantsShare: 30 }, { idleMin: -1 }, { idleMin: "x" }]) assert.throws(() => conseil.saveRules(admin, input as unknown as Rules), { status: 400 }, JSON.stringify(input));
  assert.deepEqual(conseil.settings(), before);
});

test("seul l'admin change les taux et les seuils", () => {
  const { conseil } = setup();
  assert.throws(() => conseil.saveRates(anne, change("2027-02-01", 0.02)), { status: 403 });
  assert.throws(() => conseil.deleteRates(anne, "2026-08-01"), { status: 403 });
  assert.throws(() => conseil.saveRules(anne, { idleMin: 5 }), { status: 403 });
});

test("un membre ne reçoit que ses pistes, l'admin celles de tout le foyer", async () => {
  const { conseil, world } = setup();
  const mine = await conseil.pistes(anne);
  assert.ok(mine.length > 0 && mine.every((p) => p.memberId === "anne"));
  const all = await conseil.pistes(admin);
  assert.ok(new Set(all.map((p) => p.memberId)).size > 3);
  assert.deepEqual(all.filter((p) => p.memberId === "anne"), mine, "les mêmes, vues par l'admin");
  assert.deepEqual(world.asked, [anne, admin], "les autres services sont interrogés avec les droits de la personne");
  await assert.rejects(conseil.pistes({ memberId: null, role: "membre" }), { status: 401 });
});

test("les pistes de Matthieu, de la plus à la moins importante", async () => {
  const { conseil } = setup();
  const list = (await conseil.pistes(admin)).filter((i) => i.memberId === "matthieu");
  assert.deepEqual(
    list.map((i) => i.id.replace("matthieu-", "")),
    ["plafond-alimentation", "plafond-restaurants", "plafond-shopping", "dort", "streaming", "plafond", "placer"],
  );
  const gain = (k: string) => list.find((i) => i.id === `matthieu-${k}`)!.yearlyGain;
  assert.equal(gain("dort"), Math.round(9800 * 0.017));
  assert.equal(gain("streaming"), Math.round((13.49 + 9.99) * 12));
});

test("LEP à remplir, LEP possible ; foyer vide sans piste", async () => {
  const list = await setup().conseil.pistes(admin);
  assert.equal(list.find((i) => i.id === "henri-lep")!.yearlyGain, Math.round(4200 * (0.025 - 0.017)));
  assert.ok(list.some((i) => i.id === "marguerite-lep-eligible"));
  assert.deepEqual(await setup(EMPTY_DATA).conseil.pistes(admin), []);
});

test("changer un taux ou un seuil change les pistes", async () => {
  const { conseil } = setup();
  const piste = async (id: string) => (await conseil.pistes(admin)).find((i) => i.id === id);
  conseil.saveRates(admin, change("2026-12-01", 0.0325, { "livret-a": { rate: 0.0325, ceiling: 30000 } }));
  assert.equal((await piste("matthieu-dort"))!.yearlyGain, Math.round(9800 * 0.0325));
  assert.match((await piste("matthieu-dort"))!.detail, /3,25/);
  assert.equal(await piste("matthieu-plafond"), undefined, "le Livret A n'est plus plein");

  conseil.saveRules(admin, { idleMin: 10_000, lepMaxIncome: 100 });
  assert.equal(await piste("matthieu-dort"), undefined);
  assert.equal(await piste("marguerite-lep-eligible"), undefined);
  assert.equal(conseil.settings().rules.wantsShare, 0.3, "les autres seuils ne bougent pas");
});

test("les textes suivent les seuils choisis", () => {
  const spender: Data = { ...EMPTY_DATA, members: [{ id: "a", name: "Ana", role: "membre", monthlyIncome: 1000, idleThreshold: 0, emergencyMonths: 0 }], budgets: [{ memberId: "a", month: "2026-12-01", amounts: { loisirs: 950 } }] };
  const rates = setup().conseil.settings().current.rates;
  const detail = (rules: Partial<Rules>, id: string) => insights(spender, null, { rates, rules: { ...INITIAL_RULES, ...rules } }).find((i) => i.id === `a-${id}`)?.detail;
  assert.match(detail({}, "envies")!, /50 \/ 30 \/ 20 vise 30 %/);
  assert.match(detail({ wantsShare: 0.25 }, "envies")!, /repère du foyer est de 25 %.*700/);
  assert.match(detail({ savingsShare: 0.15 }, "taux")!, /Moins de 15 %/);
  assert.equal(detail({ savingsShare: 0.05 }, "taux"), undefined);
});

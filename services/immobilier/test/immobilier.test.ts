// Tests du service immobilier sans HTTP : reprise, droits, estimation, suppression.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Action, PropertyInput } from "@cf/domain/actions";
import type { CommunePrice } from "@cf/domain/estimation";
import { SEED_DATA } from "@cf/domain/seed";
import type { Property } from "@cf/domain/types";
import { isPrivileged, type Caller } from "@cf/service-kit";
import { openDb } from "../src/db";
import { parseSynthese } from "../src/dvf";
import { Immobilier, type Sources } from "../src/service";

const admin = { memberId: "matthieu", role: "admin" as const };
const anne = { memberId: "anne", role: "membre" as const };
const henri = { memberId: "henri", role: "membre" as const };
const service = { memberId: null, role: "service" as const };

const caluire: CommunePrice = { code: "69034", name: "Caluire-et-Cuire", departement: "69", pricePerM2: 4000, year: 2025, sales: 250, evolution2021: 2, departementPricePerM2: 3600 };
const flat: PropertyInput = { kind: "appartement", communeCode: "69034", communeName: "Caluire-et-Cuire", surface: 50, condition: "correct", outdoor: false, poorEnergy: false };
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

/** Le service avec, autour de lui, les comptes de la démonstration et un seul prix de commune. */
async function setup(over: Partial<Sources> = {}) {
  const world = { accounts: SEED_DATA.accounts, price: caluire as CommunePrice | undefined, online: true, month: "2026-12-01" };
  const s = new Immobilier(openDb(":memory:"), {
    legacy: async () => [],
    accountsOf: async (c: Caller) => (isPrivileged(c) ? world.accounts : world.accounts.filter((a) => a.owners.some((o) => o.memberId === c.memberId))),
    commune: async (code) => {
      if (!world.online) throw new Error("pas d'internet");
      return code === world.price?.code ? world.price : undefined;
    },
    month: () => world.month,
    ...over,
  });
  const find = async (id: string, as: Caller = admin) => (await s.snapshot(as)).properties.find((p) => p.accountId === id);
  return { s, world, find };
}

test("premier lancement : reprend les biens de patrimoine et leur historique, une seule fois", async () => {
  const estimate = (date: string, mid: number) => ({ date, pricePerM2: 4000, low: 1, mid, high: 3, year: 2025, source: "X" });
  const old = [
    { accountId: "rp", ...flat, commune: caluire, rooms: 3, purchasePrice: 180000, purchaseYear: 2019, loanAccountId: "credit-rp", estimates: [estimate("2026-10-01", 10), estimate("2026-11-01", 11), estimate("2026-11-01", 12)] },
    // Ce que patrimoine a mis de côté contient des valeurs nulles.
    { accountId: "locatif", ...flat, communeCode: null, commune: null, rooms: null, manualPricePerM2: null, loanAccountId: null, estimates: [] },
  ] as unknown as Property[];
  let calls = 0;
  let down = true;
  const conn = openDb(":memory:");
  const sources: Sources = {
    legacy: async () => {
      calls++;
      if (down) throw new Error("patrimoine arrêté");
      return old;
    },
    accountsOf: async () => [], commune: async () => undefined, month: () => "2026-12-01",
  };
  const s = new Immobilier(conn, sources);
  await assert.rejects(s.snapshot(admin), { status: 503 });
  down = false;
  const { properties } = await s.snapshot(admin);
  assert.deepEqual(plain(properties), [
    { ...plain(old[0]), estimates: [estimate("2026-10-01", 10), estimate("2026-11-01", 12)] },
    { accountId: "locatif", ...plain({ ...flat, communeCode: undefined }) },
  ]);
  await new Immobilier(conn, sources).snapshot(admin);
  assert.equal(calls, 2, "un essai raté, une reprise, puis plus rien");
});

test("un membre ne voit et ne modifie que ses biens", async () => {
  const { s, find } = await setup();
  await s.run(admin, { type: "resetDemo" });
  assert.deepEqual((await s.snapshot(admin)).properties.map((p) => p.accountId), ["rp", "locatif"]);
  assert.deepEqual((await s.snapshot(service)).properties.length, 2);
  assert.deepEqual((await s.snapshot(anne)).properties.map((p) => p.accountId), ["rp"], "le bien possédé à deux");
  assert.deepEqual((await s.snapshot(henri)).properties, []);

  const before = await find("locatif");
  await assert.rejects(s.run(anne, { type: "saveProperty", accountId: "locatif", property: flat }), { status: 403 });
  await assert.rejects(s.estimate(anne, "locatif"), { status: 403 });
  await assert.rejects(s.estimateAll(anne), { status: 403 });
  for (const action of [{ type: "resetDemo" }, { type: "startEmpty", memberId: "anne" }, { type: "importData", data: SEED_DATA }] as Action[]) await assert.rejects(s.run(anne, action), { status: 403 });
  assert.deepEqual(await find("locatif"), before);

  await s.run(anne, { type: "saveProperty", accountId: "rp", property: { ...flat, surface: 130 } });
  assert.equal((await find("rp"))!.surface, 130);
});

test("crédit relié : le sien, ou celui qui l'était déjà", async () => {
  const { s, find } = await setup();
  await s.run(admin, { type: "resetDemo" });
  const save = (as: Caller, loanAccountId?: string) => s.run(as, { type: "saveProperty", accountId: "rp", property: { ...flat, loanAccountId } });
  await assert.rejects(save(anne, "credit-locatif"), { status: 403 }, "le crédit de Matthieu");
  await assert.rejects(save(anne, "cc-anne"), { status: 403 }, "un compte courant");
  await save(admin, "credit-locatif");
  await save(anne, "credit-locatif");
  assert.equal((await find("rp"))!.loanAccountId, "credit-locatif");
  await save(anne, "credit-rp");
  await save(anne);
  assert.equal((await find("rp"))!.loanAccountId, undefined);
});

test("saisie refusée : pas un bien, bien inconnu, valeurs impossibles, action d'un autre service", async () => {
  const { s } = await setup();
  const save = (accountId: string, property: unknown) => s.run(admin, { type: "saveProperty", accountId, property } as Action);
  await assert.rejects(save("cc-anne", flat), { status: 400 });
  await assert.rejects(save("inconnu", flat), { status: 404 });
  for (const wrong of [undefined, { ...flat, surface: 0 }, { ...flat, surface: "50" }, { ...flat, kind: "château" }, { ...flat, condition: "?" }, { ...flat, purchasePrice: -1 }]) await assert.rejects(save("rp", wrong), { status: 400 });
  await assert.rejects(s.run(admin, { type: "deleteAccount", accountId: "rp" }), { status: 400 });
});

test("estimation : prix du jeu de données, un résultat par mois, historique gardé", async () => {
  const { s, world, find } = await setup();
  // Le prix de la commune et les estimations envoyés par le navigateur sont ignorés.
  await s.run(anne, { type: "saveProperty", accountId: "rp", property: { ...flat, commune: { ...caluire, pricePerM2: 99999 }, estimates: [{ date: "2020-01-01" }] } as PropertyInput });
  assert.deepEqual((await find("rp"))!.commune, caluire);
  assert.equal((await find("rp"))!.estimates, undefined);

  world.month = "2026-11-01";
  const first = { date: "2026-11-01", pricePerM2: 4000, low: 180_000, mid: 200_000, high: 220_000, year: 2025, source: "Terralyse (DVF), commune" };
  assert.deepEqual((await s.estimate(anne, "rp")).property.estimates, [first]);
  world.month = "2026-12-01";
  world.price = { ...caluire, pricePerM2: 4200, year: 2026 };
  await s.estimate(anne, "rp");
  const { property } = await s.estimate(anne, "rp");
  assert.deepEqual(property.estimates, [first, { date: "2026-12-01", pricePerM2: 4200, low: 189_000, mid: 210_000, high: 231_000, year: 2026, source: "Terralyse (DVF), commune" }]);

  // Modifier le bien ne touche pas à son historique.
  await s.run(anne, { type: "saveProperty", accountId: "rp", property: { ...flat, surface: 60 } });
  assert.deepEqual((await find("rp"))!.estimates, property.estimates);
});

test("sans internet : dernier prix connu, prix saisi à la main, sinon un message clair", async () => {
  const { s, world, find } = await setup();
  await s.run(admin, { type: "resetDemo" });
  world.online = false;
  await assert.rejects(s.estimate(admin, "rp"), /pas d'internet/, "jamais eu de prix pour cette commune");
  await s.run(admin, { type: "saveProperty", accountId: "rp", property: { ...flat, manualPricePerM2: 5000 } });
  assert.equal((await s.estimate(admin, "rp")).property.estimates!.at(-1)!.source, "Prix au m² saisi");

  world.online = true;
  await s.run(admin, { type: "saveProperty", accountId: "rp", property: flat });
  world.online = false;
  await s.run(admin, { type: "saveProperty", accountId: "rp", property: { ...flat, surface: 100 } });
  assert.deepEqual((await find("rp"))!.commune, caluire);
  assert.equal((await s.estimate(admin, "rp")).property.estimates!.at(-1)!.mid, 400_000);

  await s.run(admin, { type: "saveProperty", accountId: "rp", property: { ...flat, communeCode: undefined } });
  await assert.rejects(s.estimate(admin, "rp"), { status: 400 });
});

test("réestimer tous les biens : un prix manquant n'empêche pas les autres", async () => {
  const { s, find } = await setup();
  await s.run(admin, { type: "resetDemo" }); // rp à Caluire, locatif dans une commune sans prix ici
  const { properties } = await s.estimateAll(admin);
  assert.deepEqual(properties.map((p) => p.estimates?.length ?? 0), [3, 0]);
  assert.equal((await find("rp"))!.estimates!.at(-1)!.pricePerM2, 4200, "extérieur : +5 %");
});

test("un compte supprimé emporte son bien ; un crédit supprimé est détaché", async () => {
  const { s, find } = await setup();
  await s.run(admin, { type: "resetDemo" });
  await s.accountDeleted("credit-rp");
  assert.equal((await find("rp"))!.loanAccountId, undefined);
  assert.equal((await find("locatif"))!.loanAccountId, "credit-locatif");
  await s.estimate(admin, "rp");
  await s.accountDeleted("rp");
  await s.accountDeleted("rp"); // rappelé après une panne : sans effet
  assert.deepEqual((await s.snapshot(admin)).properties.map((p) => p.accountId), ["locatif"]);
});

test("démonstration, import puis foyer vide", async () => {
  const { s } = await setup();
  await s.run(admin, { type: "resetDemo" });
  await s.estimate(admin, "rp");
  const exported = (await s.snapshot(admin)).properties;
  const accounts = SEED_DATA.accounts.map((a) => ({ ...a, property: exported.find((p) => p.accountId === a.id) }));
  await s.run(admin, { type: "startEmpty", memberId: "matthieu" });
  assert.deepEqual((await s.snapshot(admin)).properties, []);
  await s.run(admin, { type: "importData", data: { ...SEED_DATA, accounts } });
  assert.deepEqual((await s.snapshot(admin)).properties, exported, "l'historique revient aussi");
});

test("prix par commune : lecture du fichier CSV", () => {
  const csv = '﻿code_insee,commune,departement,annee_derniere,prix_m2_median_derniere_annee,ventes_derniere_annee,evolution_2021_pct,prix_m2_median_departement\r\n69034,"Caluire, et Cuire",69,2025,4100,250,-3.5,3600\r\n01002,Petit village,01,2025,,2,,2100\r\n';
  assert.deepEqual(parseSynthese(csv), [
    { code: "69034", name: "Caluire, et Cuire", departement: "69", pricePerM2: 4100, year: 2025, sales: 250, evolution2021: -3.5, departementPricePerM2: 3600 },
    { code: "01002", name: "Petit village", departement: "01", pricePerM2: null, year: 2025, sales: 2, evolution2021: null, departementPricePerM2: 2100 },
  ]);
  assert.throws(() => parseSynthese("a,b\n1,2"), /Colonnes inattendues/);
});

// Tests du service identite sans HTTP : premier lancement, connexion, sessions, droits.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_DATA } from "@cf/domain/seed";
import type { Member } from "@cf/domain/types";
import type { Caller } from "@cf/service-kit";
import { hashPassword, temporaryPassword, verifyPassword } from "../src/password";
import { Identite, openDb } from "../src/service";

const PASSWORD = "un-bon-mot-de-passe";
const DAY = 24 * 3600 * 1000;
const caller = (memberId: string, role: Caller["role"] = "membre"): Caller => ({ memberId, role });
const isStatus = (status: number) => (err: { status?: number }) => err.status === status;

/** Un service dont on contrôle l'heure ; members : ce que contenait l'ancienne base. */
function service(members: Member[] = [], demo = false) {
  const conn = openDb(":memory:");
  const clock = { now: 1_800_000_000_000 };
  return { s: new Identite(conn, async () => ({ members, demo }), () => clock.now), conn, clock };
}

/** Un foyer de démonstration : Matthieu, admin, a un compte ; Anne a été invitée. */
async function household() {
  const x = service();
  const token = await x.s.setup({ name: "Matthieu", email: "M@Test.fr", password: PASSWORD });
  await x.s.run(caller(x.s.session(token)!.memberId, "admin"), { type: "resetDemo" });
  const admin = caller("matthieu", "admin");
  const invitation = await x.s.invite(admin, { memberId: "anne", email: "anne@test.fr" });
  return { ...x, token, admin, anne: caller("anne"), invitation };
}

test("mots de passe : hachés avec sel, vérifiés, provisoires lisibles", async () => {
  const [a, b] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
  assert.notEqual(a, b);
  assert.ok(!a.includes(PASSWORD));
  assert.equal(await verifyPassword(PASSWORD, a), true);
  assert.equal(await verifyPassword(PASSWORD + "x", a), false);
  assert.match(temporaryPassword(), /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.notEqual(temporaryPassword(), temporaryPassword());
});

test("premier lancement : créer le compte admin, une seule fois", async () => {
  const { s } = service();
  assert.deepEqual(await s.setupState(), { needed: true, adminName: null });
  await assert.rejects(s.setup({ name: "", email: "m@test.fr", password: PASSWORD }), isStatus(400));
  await assert.rejects(s.setup({ name: "M", email: "pas-un-email", password: PASSWORD }), isStatus(400));
  await assert.rejects(s.setup({ name: "M", email: "m@test.fr", password: "court" }), /10 caractères/);
  // Deux demandes en même temps : une seule gagne.
  const both = await Promise.allSettled([1, 2].map((i) => s.setup({ name: "M", email: `m${i}@test.fr`, password: PASSWORD })));
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.deepEqual(await s.setupState(), { needed: false, adminName: null });
  await assert.rejects(s.setup({ name: "X", email: "x@test.fr", password: PASSWORD }), isStatus(409));
});

test("foyer vide ou démonstration : l'admin garde son compte", async () => {
  const { s } = service();
  const token = await s.setup({ name: "Paul", email: "p@test.fr", password: PASSWORD });
  const me = s.session(token)!;
  assert.equal(me.role, "admin");
  assert.equal(s.me(caller(me.memberId)).household, "a-choisir");
  await s.run(caller(me.memberId, "admin"), { type: "startEmpty", memberId: me.memberId });
  assert.equal(s.me(caller(me.memberId)).household, "pret");
  assert.deepEqual((await s.members(caller(me.memberId, "admin"))).members.map((m) => m.name), ["Paul"]);

  await s.run(caller(me.memberId, "admin"), { type: "resetDemo" });
  assert.deepEqual(s.session(token), { memberId: "matthieu", role: "admin", mustChangePassword: false }, "la session suit");
  const { members } = await s.members(caller("matthieu", "admin"));
  assert.deepEqual(members.map((m) => m.name), ["Paul", "Anne", "Arthur", "Jackie", "Marguerite", "Henri"]);
});

test("reprise : les membres et leurs réglages viennent de l'ancienne base", async () => {
  const old = SEED_DATA.members.map((m) => ({ ...m, monthlyIncome: m.monthlyIncome + 1 }));
  const { s } = service(old);
  assert.deepEqual(await s.setupState(), { needed: true, adminName: "Matthieu" });
  const token = await s.setup({ name: "Matthieu", email: "m@test.fr", password: PASSWORD });
  assert.equal(s.session(token)!.memberId, "matthieu", "relié à l'admin existant, pas de doublon");
  assert.equal(s.me(caller("matthieu")).household, "pret", "de vraies données : rien à choisir");
  const { members } = await s.members(caller("matthieu", "admin"));
  assert.deepEqual(members.map((m) => [m.id, m.monthlyIncome, m.idleThreshold, m.emergencyMonths]), old.map((m) => [m.id, m.monthlyIncome, m.idleThreshold, m.emergencyMonths]));

  const untouched = service(SEED_DATA.members, true).s;
  await untouched.setup({ name: "Matthieu", email: "m@test.fr", password: PASSWORD });
  assert.equal(untouched.me(caller("matthieu")).household, "a-choisir", "démonstration jamais modifiée : on propose encore le choix");
});

test("reprise impossible : on réessaie au lieu de démarrer vide", async () => {
  let down = true;
  const s = new Identite(openDb(":memory:"), async () => {
    if (down) throw new Error("noyau arrêté");
    return { members: SEED_DATA.members, demo: false };
  });
  await assert.rejects(s.setupState(), isStatus(503));
  down = false;
  assert.equal((await s.setupState()).adminName, "Matthieu");
});

test("connexion : e-mail sans casse, session de 30 jours, déconnexion", async () => {
  const { s, clock, conn } = await household();
  const token = await s.login({ email: " m@TEST.fr ", password: PASSWORD });
  assert.equal(s.session(token)!.memberId, "matthieu");
  assert.equal(s.session("inconnue"), null);
  assert.ok(!JSON.stringify(conn.prepare("SELECT * FROM sessions").all()).includes(token), "l'identifiant n'est pas lisible dans la base");
  clock.now += 30 * DAY - 1;
  assert.ok(s.session(token));
  clock.now += 1;
  assert.equal(s.session(token), null);
  const other = await s.login({ email: "m@test.fr", password: PASSWORD });
  s.logout(other);
  assert.equal(s.session(other), null);
});

test("connexion : même réponse pour un e-mail inconnu, 5 échecs par quart d'heure", async () => {
  const { s, clock } = await household();
  const wrong = (email: string) => s.login({ email, password: "mauvais" });
  await assert.rejects(wrong("personne@test.fr"), /E-mail ou mot de passe incorrect/);
  await assert.rejects(s.login({ email: "m@test.fr" }), isStatus(401));
  await assert.rejects(s.login({ email: { a: 1 }, password: ["x"] }), isStatus(401));
  // 1 échec déjà compté : sur 6 essais envoyés d'un coup, 4 sont examinés, 2 refusés.
  const burst = await Promise.allSettled(Array.from({ length: 6 }, () => wrong("m@test.fr")));
  const statuses = burst.map((r) => (r.status === "rejected" ? (r.reason as { status: number }).status : 200));
  assert.deepEqual(statuses.sort(), [401, 401, 401, 401, 429, 429]);
  await assert.rejects(s.login({ email: "m@test.fr", password: PASSWORD }), isStatus(429), "même le bon mot de passe attend");
  clock.now += 15 * 60 * 1000;
  assert.ok(await s.login({ email: "m@test.fr", password: PASSWORD }));
});

test("invitation : mot de passe provisoire, à changer à la première connexion", async () => {
  const { s, admin, anne, invitation } = await household();
  const token = await s.login(invitation);
  const elsewhere = await s.login(invitation);
  assert.equal(s.session(token)!.mustChangePassword, true);
  await assert.rejects(s.changePassword(anne, token, { current: "faux", next: PASSWORD }), isStatus(400));
  await assert.rejects(s.changePassword(anne, token, { current: invitation.password, next: invitation.password }), /différent/);
  await s.changePassword(anne, token, { current: invitation.password, next: PASSWORD });
  assert.deepEqual(s.session(token), { memberId: "anne", role: "membre", mustChangePassword: false });
  assert.equal(s.session(elsewhere), null, "les autres appareils sont déconnectés");
  await assert.rejects(s.login(invitation), isStatus(401));

  // Mot de passe oublié : l'admin en donne un nouveau, l'ancienne session se ferme.
  await s.invite(admin, { memberId: "anne", email: "anne@test.fr" });
  assert.equal(s.session(token), null);
  await assert.rejects(s.login({ email: "anne@test.fr", password: PASSWORD }), isStatus(401));
});

test("invitation : réservée à l'admin, un e-mail par personne", async () => {
  const { s, admin, anne } = await household();
  await assert.rejects(s.invite(anne, { memberId: "henri", email: "h@test.fr" }), isStatus(403));
  await assert.rejects(s.invite(admin, { memberId: "henri", email: "ANNE@test.fr" }), isStatus(409));
  await assert.rejects(s.invite(admin, { memberId: "personne", email: "h@test.fr" }), isStatus(404));
  await assert.rejects(s.invite(admin, { memberId: "matthieu", email: "m@test.fr" }), isStatus(400));
});

test("un membre ne voit des autres que le prénom", async () => {
  const { s, admin, anne } = await household();
  const seen = await s.members(anne);
  assert.equal(seen.members.length, 6);
  for (const m of seen.members.filter((x) => x.id !== "anne")) assert.deepEqual([m.monthlyIncome, m.idleThreshold, m.emergencyMonths], [0, 0, 0]);
  assert.equal(seen.members.find((m) => m.id === "anne")!.monthlyIncome, 3600);
  assert.deepEqual(seen.logins.map((l) => l.email), ["anne@test.fr"]);
  assert.equal((await s.members(admin)).logins.length, 2);
});

test("un membre ne modifie que ses réglages", async () => {
  const { s, admin, anne } = await household();
  await s.run(anne, { type: "updateMember", memberId: "anne", patch: { monthlyIncome: 3700 } });
  assert.equal((await s.members(admin)).members.find((m) => m.id === "anne")!.monthlyIncome, 3700);
  const refused = [
    { type: "updateMember", memberId: "matthieu", patch: { monthlyIncome: 1 } },
    { type: "updateMember", memberId: "anne", patch: { role: "admin" } },
    { type: "addMember", id: "z", name: "Z" },
    { type: "resetDemo" },
    { type: "startEmpty", memberId: "anne" },
    { type: "importData", data: SEED_DATA },
  ] as const;
  for (const action of refused) await assert.rejects(s.run(anne, action), isStatus(403), action.type);
  await assert.rejects(s.run(admin, { type: "deleteGoal", id: "g1" }), isStatus(400));
});

test("les valeurs reçues sont vérifiées, et il reste toujours un admin", async () => {
  const { s, admin } = await household();
  await assert.rejects(s.run(admin, { type: "updateMember", memberId: "anne", patch: { monthlyIncome: -1 } }), isStatus(400));
  await assert.rejects(s.run(admin, { type: "updateMember", memberId: "anne", patch: { name: "  " } }), isStatus(400));
  await assert.rejects(s.run(admin, { type: "addMember", id: "anne", name: "Anne" }), isStatus(409));
  await assert.rejects(s.run(admin, { type: "updateMember", memberId: "matthieu", patch: { role: "membre" } }), /au moins un administrateur/);
  assert.equal((await s.members(admin)).members[0].role, "admin", "rien n'est écrit");
  await s.run(admin, { type: "updateMember", memberId: "anne", patch: { role: "admin" } });
  await s.run(admin, { type: "updateMember", memberId: "matthieu", patch: { role: "membre" } });
});

test("import : l'admin reste connecté, les comptes des membres disparus sont fermés", async () => {
  const { s, token, admin, invitation } = await household();
  const anneToken = await s.login(invitation);
  const members: Member[] = [{ id: "zoe", name: "Zoé", role: "membre", monthlyIncome: 10, idleThreshold: 0, emergencyMonths: 3 }];
  await s.run(admin, { type: "importData", data: { ...SEED_DATA, members } });
  assert.deepEqual((await s.members(admin)).members.map((m) => m.id).sort(), ["matthieu", "zoe"]);
  assert.equal(s.session(token)!.role, "admin");
  assert.equal(s.session(anneToken), null);
});

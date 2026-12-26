// Tests du service assistant sans HTTP et sans internet : un faux Claude répond à travers le vrai SDK.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import Database from "better-sqlite3";
import { SEED_DATA } from "@cf/domain/seed";
import type { Data } from "@cf/domain/types";
import { HttpError, type Caller } from "@cf/service-kit";
import { openDb } from "../src/db";
import { Assistant } from "../src/service";
import { searchKnowledge, type Dossier } from "../src/tools";

const admin: Caller = { memberId: "matthieu", role: "admin" };
const anne: Caller = { memberId: "anne", role: "membre" };
const ask = (content: string) => [{ role: "user", content }];

type Request = { model: string; fallbacks: unknown; system: string; messages: { role: string; content: string | { type: string; content?: unknown }[] }[]; tools: { name: string }[] };
type Tool = { name: string; input?: object };

/** Un Claude qui appelle d'abord ces outils, puis répond. Garde les requêtes reçues. */
function fakeClaude(tools: Tool[] = [], stop: { reason: string; text: string } = { reason: "end_turn", text: "Voilà." }) {
  const requests: Request[] = [];
  const reply = (body: object) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  const client = new Anthropic({
    apiKey: "faux",
    baseURL: "http://claude.invalid",
    maxRetries: 0,
    fetch: async (_url, init) => {
      const request = JSON.parse(String(init?.body)) as Request;
      requests.push(request);
      const message = { id: "msg", type: "message", role: "assistant", model: request.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_sequence: null };
      if (requests.length === 1 && tools.length) return reply({ ...message, stop_reason: "tool_use", content: tools.map((t, i) => ({ type: "tool_use", id: `t${i}`, name: t.name, input: t.input ?? {} })) });
      return reply({ ...message, stop_reason: stop.reason, content: stop.text ? [{ type: "text", text: stop.text }] : [] });
    },
  });
  /** Ce que les outils ont répondu à Claude. */
  const results = () => (requests.at(-1)!.messages.at(-1)!.content as { type: string; content?: unknown }[]).map((r) => JSON.parse(typeof r.content === "string" ? r.content : (r.content as { text: string }[])[0].text) as Record<string, unknown>);
  return { client, requests, results };
}

/** Le dossier que les vrais services donneraient à cet appelant. */
function dossierOf(caller: Caller): Dossier {
  const d = SEED_DATA;
  const mine = <T extends { memberId: string }>(list: T[]) => (caller.role === "admin" ? list : list.filter((x) => x.memberId === caller.memberId));
  const data: Data = {
    accounts: caller.role === "admin" ? d.accounts : d.accounts.filter((a) => a.owners.some((o) => o.memberId === caller.memberId)),
    members: d.members.map((m) => (caller.role === "admin" || m.id === caller.memberId ? m : { ...m, monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 0, budgetTargets: undefined })),
    budgets: mine(d.budgets), subscriptions: mine(d.subscriptions), transactions: mine(d.transactions), goals: mine(d.goals),
  };
  const rate = { rate: 0.02, ceiling: 20000 };
  return { data, current: { from: "2026-08-01", rates: { "livret-a": rate, ldds: rate, lep: rate } }, pistes: [] };
}

function setup(claude = fakeClaude()) {
  const asked: Caller[] = [];
  const conn = openDb(":memory:", "/absent.db");
  const assistant = new Assistant(conn, async (caller) => (asked.push(caller), dossierOf(caller)), () => claude.client);
  return { assistant, conn, asked, claude };
}

test("une question : Claude lit les comptes avec un outil, répond, et l'échange est noté", async () => {
  const { assistant, asked, claude } = setup(fakeClaude([{ name: "vue_ensemble" }, { name: "taux_reglementes" }]));
  assert.deepEqual(await assistant.ask(admin, ask("Combien on a en tout ?")), { answer: "Voilà." });
  assert.deepEqual(asked, [admin], "les services sont interrogés avec les droits de la personne");
  const [first] = claude.requests;
  assert.equal(first.model, "claude-opus-5-5");
  assert.equal(first.fallbacks, "default");
  assert.match(first.system, /Matthieu, l'administrateur/);
  const [overview, rates] = claude.results();
  assert.equal(overview.perimetre, "tout le foyer");
  assert.equal((overview.par_membre as unknown[]).length, SEED_DATA.members.length);
  assert.match(JSON.stringify(rates), /"Livret A","taux":"2,0\s%"/);

  const { questions, more } = assistant.questions(admin);
  assert.deepEqual([questions.length, more], [1, false]);
  assert.deepEqual([questions[0].memberId, questions[0].question, questions[0].answer], ["matthieu", "Combien on a en tout ?", "Voilà."]);
  assert.ok(Math.abs(Date.now() - Date.parse(questions[0].at)) < 60_000, questions[0].at);
});

test("un membre n'obtient que ses comptes, même en demandant ceux d'un autre", async () => {
  const names = ["vue_ensemble", "liste_comptes", "budget_du_mois", "chercher_mouvements", "abonnements", "objectifs_epargne", "pistes"];
  const { assistant, claude } = setup(fakeClaude([...names.map((name) => ({ name, input: { membre: "Matthieu" } })), { name: "historique_compte", input: { compte: "cc-matthieu" } }]));
  await assistant.ask(anne, ask("Combien a Matthieu ?"));
  const results = claude.results();
  const history = results.pop()!;
  for (const [i, r] of results.entries()) {
    assert.equal(r.perimetre, "Anne", names[i]);
    assert.match(String(r.note), /Accès limité/, names[i]);
  }
  assert.equal(results[0].par_membre, undefined);
  assert.match(String(history.erreur), /introuvable/);
  assert.match(claude.requests[0].system, /ne voit que ses propres comptes/);
});

test("tous les outils annoncés répondent, et aucun n'écrit", async () => {
  const { assistant, claude } = setup();
  await assistant.ask(admin, ask("Bonjour"));
  const names = claude.requests[0].tools.map((t) => t.name);
  assert.deepEqual(names, ["vue_ensemble", "liste_comptes", "historique_compte", "budget_du_mois", "chercher_mouvements", "abonnements", "objectifs_epargne", "pistes", "taux_reglementes", "chercher_fiches"]);
  const all = fakeClaude(names.map((name) => ({ name, input: name === "historique_compte" ? { compte: "cc-matthieu" } : name === "chercher_fiches" ? { recherche: "plafond LEP" } : {} })));
  await setup(all).assistant.ask(admin, ask("Tout"));
  assert.equal(all.results().filter((r) => !r.erreur).length, names.length);
});

test("longue conversation : les derniers messages, en commençant toujours par une question", async () => {
  const { assistant, claude } = setup();
  const long = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `message ${i}` }));
  await assistant.ask(admin, long);
  const { messages } = claude.requests[0];
  assert.deepEqual([messages[0], messages.length], [{ role: "user", content: "message 2" }, 11]);
  assert.equal(messages.at(-1)!.content, "message 12");
});

test("sans question ou sans membre : refusé, sans appeler Claude", async () => {
  const { assistant, claude, asked } = setup();
  for (const input of [undefined, null, "x", [], [null], [{ role: "user", content: "  " }], [{ role: "user", content: 3 }], [{ role: "system", content: "x" }], [{ role: "user", content: "a" }, { role: "assistant", content: "b" }]]) {
    await assert.rejects(assistant.ask(admin, input), { status: 400, message: "Aucune question." }, JSON.stringify(input));
  }
  await assert.rejects(assistant.ask({ memberId: null, role: "membre" }, ask("x")), { status: 401 });
  await assert.rejects(assistant.ask({ memberId: "inconnu", role: "membre" }, ask("x")), { status: 400 });
  assert.equal(claude.requests.length, 0);
  assert.equal(asked.length, 1);
});

test("refus ou réponse vide : une phrase claire", async () => {
  const refused = setup(fakeClaude([], { reason: "refusal", text: "" }));
  assert.match((await refused.assistant.ask(admin, ask("x"))).answer, /ne peux pas répondre/);
  const empty = setup(fakeClaude([], { reason: "end_turn", text: "" }));
  assert.match((await empty.assistant.ask(admin, ask("x"))).answer, /reposer la question/);
});

test("Claude indisponible : message d'aide, rien n'est noté", async () => {
  const failing = (status: number) => new Anthropic({ apiKey: "faux", maxRetries: 0, fetch: async () => new Response(JSON.stringify({ type: "error", error: { type: "x", message: "x" } }), { status, headers: { "content-type": "application/json" } }) });
  const offline = () => new Anthropic({ apiKey: "faux", maxRetries: 0, fetch: () => Promise.reject(new TypeError("fetch failed")) });
  const conn = openDb(":memory:", "/absent.db");
  const cases: [() => Anthropic, number, RegExp][] = [
    [() => failing(401), 503, /pas encore relié à Claude.*ant auth login/],
    [() => failing(429), 429, /réessaie dans une minute/],
    [() => failing(500), 502, /erreur \(500\)/],
    [offline, 503, /connexion internet/],
  ];
  for (const [client, status, message] of cases) await assert.rejects(new Assistant(conn, async (c) => dossierOf(c), client).ask(admin, ask("x")), { status, message });
  assert.deepEqual(new Assistant(conn, async (c) => dossierOf(c)).questions(admin).questions, []);
});

test("sans clé ni connexion : le message qui dit comment relier l'assistant", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cf-assistant-"));
  const saved = { ...process.env };
  // Ni clé, ni connexion « ant auth login » de cet ordinateur.
  for (const name of Object.keys(process.env)) if (name.startsWith("ANTHROPIC_")) delete process.env[name];
  Object.assign(process.env, { ANTHROPIC_CONFIG_DIR: dir, APPDATA: dir, HOME: dir, USERPROFILE: dir });
  try {
    const client = () => new Anthropic({ maxRetries: 0, fetch: async () => assert.fail("rien ne doit partir vers Claude") });
    await assert.rejects(new Assistant(openDb(":memory:", "/absent.db"), async (c) => dossierOf(c), client).ask(admin, ask("x")), { status: 503, message: /pas encore relié à Claude/ });
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un service arrêté : message clair ; son propre refus est transmis tel quel", async () => {
  const conn = openDb(":memory:", "/absent.db");
  await assert.rejects(new Assistant(conn, () => Promise.reject(new TypeError("fetch failed"))).ask(admin, ask("x")), { status: 503, message: /un des services/ });
  await assert.rejects(new Assistant(conn, () => Promise.reject(new HttpError(403, "Non."))).ask(admin, ask("x")), { status: 403, message: "Non." });
});

test("journal : réservé à l'admin, du plus récent au plus ancien, 50 à la fois", async () => {
  const { assistant, conn } = setup();
  const insert = conn.prepare("INSERT INTO assistant_log (member_id, question, answer) VALUES ('anne', ?, 'R')");
  for (let i = 1; i <= 60; i++) insert.run(`Q${i}`);
  const first = assistant.questions(admin);
  assert.deepEqual([first.questions.length, first.questions[0].question, first.more], [50, "Q60", true]);
  const rest = assistant.questions(admin, first.questions.at(-1)!.id);
  assert.deepEqual([rest.questions.length, rest.questions.at(-1)!.question, rest.more], [10, "Q1", false]);
  assert.throws(() => assistant.questions(anne), { status: 403 });
});

test("reprise : les anciennes questions sont recopiées une seule fois, l'ancien fichier reste intact", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cf-assistant-"));
  const [oldFile, file] = [path.join(dir, "ancienne.db"), path.join(dir, "assistant.db")];
  try {
    const old = new Database(oldFile);
    old.exec("CREATE TABLE assistant_log (id INTEGER PRIMARY KEY, member_id TEXT, question TEXT, answer TEXT, tools_used TEXT, created_at TEXT); INSERT INTO assistant_log VALUES (7, 'anne', 'Q1', 'R1', 'pistes', '2026-12-20 10:00:00'), (9, NULL, 'Q2', 'R2', '', '2026-12-21 10:00:00')");
    old.close();
    const before = readFileSync(oldFile);
    openDb(file, oldFile).close();
    const conn = openDb(file, oldFile);
    const { questions } = new Assistant(conn, async (c) => dossierOf(c)).questions(admin);
    assert.deepEqual(questions, [{ id: 2, memberId: null, question: "Q2", answer: "R2", at: "2026-12-21T10:00:00Z" }, { id: 1, memberId: "anne", question: "Q1", answer: "R1", at: "2026-12-20T10:00:00Z" }]);
    conn.close();
    assert.deepEqual(readFileSync(oldFile), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("fiches d'aide : recherche sans accents, mots courants ignorés, alignées sur le code", () => {
  const conn = openDb(":memory:", "/absent.db");
  assert.ok(searchKnowledge(conn, "qu'est-ce que l'épargne de précaution ?").length > 0);
  assert.equal(searchKnowledge(conn, "questions posées assistant")[0]?.slug, "utiliser-central-finance");
  assert.deepEqual(searchKnowledge(conn, "comment je fais pour"), []);
});

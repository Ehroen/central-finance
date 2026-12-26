// Tests de la passerelle, avec de faux services derrière elle.
import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";

type Call = { method: string; url: string; headers: IncomingHttpHeaders; body: string };
const TOKENS = { matthieu: "m".repeat(43), anne: "a".repeat(43), henri: "h".repeat(43) };
const cookie = (who: keyof typeof TOKENS) => ({ cookie: `autre=1; cf_session=${TOKENS[who]}` });

let calls: Call[] = [];
let checks = 0;
let sessions: Record<string, unknown>;
const servers: Server[] = [];
let gateway: { close: () => Promise<unknown>; server: Server };
let url = "";

const listen = (server: Server) => new Promise<number>((done) => server.listen(0, "127.0.0.1", () => done((server.address() as AddressInfo).port)));

/** Un service qui note ce qu'il reçoit ; il sait aussi jouer le rôle d'identite. */
async function fakeService(): Promise<string> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/health") return res.end("{}");
      if (req.url!.startsWith("/internal/session/")) {
        checks++;
        return res.end(JSON.stringify({ session: sessions[req.url!.split("/").at(-1)!] ?? null }));
      }
      calls.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      if (req.url === "/refus") res.statusCode = 403;
      if (req.url === "/login" || req.url === "/snapshot") res.setHeader("set-cookie", "cf_session=neuf; HttpOnly");
      res.end(JSON.stringify({ ok: true }));
    });
  });
  servers.push(server);
  return `http://127.0.0.1:${await listen(server)}`;
}

before(async () => {
  process.env.CF_IDENTITE_URL = await fakeService();
  process.env.CF_NOYAU_URL = await fakeService();
  process.env.CF_BUDGET_URL = await fakeService();
  process.env.CF_IMMOBILIER_URL = await fakeService();
  process.env.CF_CONSEIL_URL = await fakeService();
  process.env.CF_PATRIMOINE_URL = "http://127.0.0.1:1"; // service arrêté
  process.env.CF_INTERNAL_TOKEN = "jeton-de-test";
  process.env.CF_LOG_LEVEL = "silent"; // la panne simulée est voulue
  process.env.PORT = "0";
  gateway = (await import("../src/main")).app as unknown as typeof gateway;
  url = `http://127.0.0.1:${(gateway.server.address() as AddressInfo).port}`;
});
after(async () => {
  await gateway.close();
  for (const s of servers) s.close();
});
beforeEach(async () => {
  sessions = {
    [TOKENS.matthieu]: { memberId: "matthieu", role: "admin", mustChangePassword: false },
    [TOKENS.anne]: { memberId: "anne", role: "membre", mustChangePassword: false },
    [TOKENS.henri]: { memberId: "henri", role: "membre", mustChangePassword: true },
  };
  await post("/api/identite/login", {}, "{}"); // une écriture dans identite vide le cache des sessions
  calls = [];
  checks = 0;
});

const get = (path: string, headers: Record<string, string> = {}) => fetch(url + path, { headers });
const post = (path: string, headers: Record<string, string>, body: string) => fetch(url + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

test("santé : dit quel service ne répond pas", async () => {
  assert.deepEqual(await (await get("/api/health")).json(), { gateway: true, services: { identite: true, patrimoine: false, budget: true, immobilier: true, conseil: true, noyau: true } });
});

test("sans session valable : 401 partout, rien n'est transmis", async () => {
  const forged = { "x-cf-member": "matthieu", "x-cf-role": "admin", "x-cf-internal-token": "jeton-de-test" };
  for (const headers of [{}, forged, { cookie: "cf_session=" + "z".repeat(43) }, { cookie: "cf_session=../members" }] as Record<string, string>[]) {
    for (const path of ["/api/budget/snapshot", "/api/patrimoine/snapshot", "/api/identite/me", "/api/identite/members", "/api/identite/internal/members", "/api/autre/x", "/api/x"]) {
      assert.equal((await get(path, headers)).status, 401, path);
    }
    assert.equal((await post("/api/budget/actions", headers, "{}")).status, 401);
    assert.equal((await post("/api/identite/invitations", headers, "{}")).status, 401);
  }
  assert.equal(calls.length, 0);
});

test("l'identité vient de la session, jamais des en-têtes du navigateur", async () => {
  const res = await post("/api/budget/actions?x=1", { ...cookie("anne"), "x-cf-member": "matthieu", "x-cf-role": "admin", "x-cf-internal-token": "faux", "x-cf-session": "faux" }, '{"a":1}');
  assert.equal(res.status, 200);
  const call = calls.at(-1)!;
  assert.equal(`${call.method} ${call.url}`, "POST /actions?x=1");
  assert.equal(call.body, '{"a":1}');
  assert.equal(call.headers["x-cf-member"], "anne");
  assert.equal(call.headers["x-cf-role"], "membre");
  assert.equal(call.headers["x-cf-internal-token"], "jeton-de-test");
  assert.equal(call.headers["x-cf-session"], undefined, "seul identite reçoit l'identifiant de session");
  await get("/api/identite/me", cookie("anne"));
  assert.equal(calls.at(-1)!.headers["x-cf-session"], TOKENS.anne);
});

test("connexion ouverte à tous, en JSON seulement ; seul identite pose un cookie", async () => {
  const res = await post("/api/identite/login", { "x-cf-member": "matthieu", "x-cf-role": "admin" }, "{}");
  assert.equal(res.headers.get("set-cookie"), "cf_session=neuf; HttpOnly");
  assert.equal(calls.at(-1)!.headers["x-cf-role"], undefined);
  assert.equal((await fetch(`${url}/api/identite/login`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" })).status, 415);
  assert.equal((await get("/api/budget/snapshot", cookie("anne"))).headers.get("set-cookie"), null);
});

test("mot de passe provisoire : il faut d'abord le changer", async () => {
  assert.equal((await get("/api/budget/snapshot", cookie("henri"))).status, 403);
  assert.equal((await get("/api/identite/members", cookie("henri"))).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await get("/api/identite/me", cookie("henri"))).status, 200);
  assert.equal((await post("/api/identite/password", cookie("henri"), "{}")).status, 200);
});

test("sessions gardées en mémoire, oubliées dès qu'identite change", async () => {
  await get("/api/budget/snapshot", cookie("anne"));
  await get("/api/budget/snapshot", cookie("anne"));
  assert.equal(checks, 1);
  delete sessions[TOKENS.anne];
  await post("/api/identite/logout", cookie("anne"), "{}");
  assert.equal((await get("/api/budget/snapshot", cookie("anne"))).status, 401);
});

test("routes internes, refus du service, service arrêté, service inconnu", async () => {
  const headers = cookie("matthieu");
  for (const path of ["/api/noyau/internal/legacy-members", "/api/identite/internal/members", "/api/identite/%69nternal/members"]) assert.equal((await get(path, headers)).status, 404, path);
  assert.equal(calls.length, 0);
  assert.equal((await get("/api/noyau/refus", headers)).status, 403);
  assert.equal((await get("/api/patrimoine/snapshot", headers)).status, 503);
  assert.equal((await get("/api/autre/snapshot", headers)).status, 404);
});

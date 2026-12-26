// Tests de la passerelle, avec de faux services derrière elle.
import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

type Call = { method: string; url: string; headers: IncomingHttpHeaders; body: string };
const calls: Call[] = [];
let noyau: Server;
let gateway: { close: () => Promise<unknown>; server: Server };
let url = "";

const listen = (server: Server) => new Promise<number>((done) => server.listen(0, "127.0.0.1", () => done((server.address() as AddressInfo).port)));

before(async () => {
  noyau = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/internal/members") return res.end(JSON.stringify({ members: [{ id: "matthieu", role: "admin" }, { id: "anne", role: "membre" }] }));
      if (req.url === "/health") return res.end("{}");
      calls.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      if (req.url === "/refus") res.statusCode = 403;
      res.end(JSON.stringify({ ok: true }));
    });
  });
  process.env.CF_NOYAU_URL = `http://127.0.0.1:${await listen(noyau)}`;
  process.env.CF_PATRIMOINE_URL = "http://127.0.0.1:1"; // service arrêté
  process.env.CF_INTERNAL_TOKEN = "jeton-de-test";
  process.env.CF_LOG_LEVEL = "silent"; // la panne simulée est voulue
  process.env.PORT = "0";
  gateway = (await import("../src/main")).app as unknown as typeof gateway;
  url = `http://127.0.0.1:${(gateway.server.address() as AddressInfo).port}`;
});
after(async () => {
  await gateway.close();
  noyau.close();
});

test("santé : dit quel service ne répond pas", async () => {
  assert.deepEqual(await (await fetch(`${url}/api/health`)).json(), { gateway: true, services: { patrimoine: false, noyau: true } });
});

test("sans membre, ou membre inconnu : 401", async () => {
  assert.equal((await fetch(`${url}/api/noyau/snapshot`)).status, 401);
  assert.equal((await fetch(`${url}/api/noyau/snapshot`, { headers: { "x-cf-member": "inconnu" } })).status, 401);
  assert.equal(calls.length, 0, "rien n'est transmis au service");
});

test("transmet le chemin, le corps, le jeton et le vrai rôle du membre", async () => {
  const res = await fetch(`${url}/api/noyau/actions?x=1`, {
    method: "POST",
    // Le navigateur essaie de se faire passer pour un admin : la passerelle n'en tient pas compte.
    headers: { "x-cf-member": "anne", "x-cf-role": "admin", "x-cf-internal-token": "faux", "content-type": "application/json" },
    body: '{"a":1}',
  });
  assert.equal(res.status, 200);
  const call = calls.at(-1)!;
  assert.equal(`${call.method} ${call.url}`, "POST /actions?x=1");
  assert.equal(call.body, '{"a":1}');
  assert.equal(call.headers["x-cf-member"], "anne");
  assert.equal(call.headers["x-cf-role"], "membre");
  assert.equal(call.headers["x-cf-internal-token"], "jeton-de-test");
});

test("refus du service, service arrêté, service inconnu", async () => {
  const headers = { "x-cf-member": "anne" };
  assert.equal((await fetch(`${url}/api/noyau/refus`, { headers })).status, 403);
  assert.equal((await fetch(`${url}/api/patrimoine/snapshot`, { headers })).status, 503);
  assert.equal((await fetch(`${url}/api/autre/snapshot`, { headers })).status, 404);
});

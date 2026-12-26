// Tests du socle : santé, jeton interne, identité transmise, droits, erreurs.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { HttpError, INTERNAL_TOKEN, isPrivileged, requireAdmin, requireService, startService } from "../src/index";

let app: Awaited<ReturnType<typeof startService>>;
let url = "";

before(async () => {
  delete process.env.PORT;
  app = await startService({
    name: "test",
    port: 0, // un port libre
    routes: (a) => {
      a.get("/qui", async (req) => req.caller);
      a.get("/admin", async (req) => (requireAdmin(req.caller), { ok: true }));
      a.get("/interne", async (req) => (requireService(req.caller), { ok: true }));
      a.get("/introuvable", async () => {
        throw new HttpError(404, "Rien ici.");
      });
    },
  });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
after(() => app.close());

const get = (path: string, headers: Record<string, string> = {}) => fetch(url + path, { headers });
const as = (role: string, member?: string) => ({ "x-cf-internal-token": INTERNAL_TOKEN, "x-cf-role": role, ...(member ? { "x-cf-member": member } : {}) });

test("la santé répond sans jeton, le reste non", async () => {
  assert.deepEqual(await (await get("/health")).json(), { service: "test", ok: true });
  assert.equal((await get("/qui")).status, 401);
  assert.equal((await get("/qui", { "x-cf-internal-token": "faux", "x-cf-role": "admin" })).status, 401);
});

test("l'identité transmise par la passerelle est lue", async () => {
  assert.deepEqual(await (await get("/qui", as("membre", "anne"))).json(), { memberId: "anne", role: "membre" });
  assert.deepEqual(await (await get("/qui", as("roi", "anne"))).json(), { memberId: null, role: "membre" }, "un rôle inconnu ne donne aucun droit");
});

test("droits : admin et service interne", async () => {
  assert.equal((await get("/admin", as("membre", "anne"))).status, 403);
  assert.equal((await get("/admin", as("admin", "matthieu"))).status, 200);
  assert.equal((await get("/interne", as("admin", "matthieu"))).status, 403);
  assert.equal((await get("/interne", as("service"))).status, 200);
  assert.equal(isPrivileged({ memberId: "anne", role: "membre" }), false);
});

test("une HttpError garde son code et son message", async () => {
  const res = await get("/introuvable", as("service"));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "Rien ici." });
});

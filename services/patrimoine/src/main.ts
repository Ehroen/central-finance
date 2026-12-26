// Service patrimoine : comptes, titulaires et parts, relevés mensuels.
//   GET  /snapshot  comptes visibles par l'appelant
//   POST /actions   { action } : modification (saisie des soldes, ajout, suppression…)

import type { Action } from "@cf/domain/actions";
import { SERVICES, callService, requireService, startService } from "@cf/service-kit";
import { openDb } from "./db";
import { Patrimoine } from "./service";

const patrimoine = new Patrimoine(
  openDb(),
  async (accountId) => {
    // Budget détache les objectifs, immobilier oublie le bien. On vérifie d'abord que les deux répondent.
    const linked = ["budget", "immobilier"] as const;
    await Promise.all(linked.map((service) => callService(service, "/health")));
    for (const service of linked) await callService(service, "/internal/account-deleted", { method: "POST", body: { accountId } });
  },
);

await startService({
  name: "patrimoine",
  port: SERVICES.patrimoine,
  routes: (app) => {
    app.get("/snapshot", async (req) => patrimoine.snapshot(req.caller));
    app.post("/actions", async (req) => {
      await patrimoine.run(req.caller, (req.body as { action: Action }).action);
      return { ok: true };
    });
    app.get("/internal/legacy-properties", async (req) => {
      requireService(req.caller);
      return patrimoine.legacyProperties();
    });
  },
});

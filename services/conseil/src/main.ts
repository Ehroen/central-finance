// Service conseil : pistes, taux des livrets réglementés, seuils des règles.
//   GET  /snapshot          taux en vigueur, historique, seuils
//   GET  /pistes            les pistes de l'appelant (de tout le foyer pour l'admin)
//   POST /taux              { from, rates } : nouveaux taux à partir d'une date (admin)
//   POST /taux/supprimer    { from } : retire un changement (admin)
//   POST /seuils            { <seuil>: valeur } : change des seuils (admin)

import type { Rules, RateChange } from "@cf/domain/advice";
import { assemble, type Account, type BudgetData, type Member } from "@cf/domain/types";
import { SERVICES, callService, startService } from "@cf/service-kit";
import { Conseil, openDb } from "./service";

const conseil = new Conseil(openDb(), {
  dataOf: async (caller) => {
    // Chaque service applique ses droits : un membre n'obtient ici que ce qui est à lui.
    const [{ accounts }, budget, { members }] = await Promise.all([
      callService<{ accounts: Account[] }>("patrimoine", "/snapshot", { caller }),
      callService<BudgetData>("budget", "/snapshot", { caller }),
      callService<{ members: Member[] }>("identite", "/members", { caller }),
    ]);
    return assemble({ accounts, budget, members });
  },
  today: () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }), // sv-SE : AAAA-MM-JJ
});

await startService({
  name: "conseil",
  port: SERVICES.conseil,
  routes: (app) => {
    app.get("/snapshot", async () => conseil.settings());
    app.get("/pistes", async (req) => ({ pistes: await conseil.pistes(req.caller) }));
    app.post("/taux", async (req) => conseil.saveRates(req.caller, req.body as Partial<RateChange> | null));
    app.post("/taux/supprimer", async (req) => conseil.deleteRates(req.caller, (req.body as { from?: unknown } | null)?.from));
    app.post("/seuils", async (req) => conseil.saveRules(req.caller, req.body as Partial<Rules> | null));
  },
});

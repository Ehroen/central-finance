// Service assistant : « Poser une question », fiches d'aide, journal des questions.
//   POST /questions           { messages } : question de l'appelant, avec la conversation
//   GET  /questions?before=   le journal des questions du foyer (admin)

import type { Advice } from "@cf/domain/advice";
import type { Insight } from "@cf/domain/insights";
import { assemble, type Account, type BudgetData, type Member, type Property } from "@cf/domain/types";
import { SERVICES, callService, startService } from "@cf/service-kit";
import { openDb } from "./db";
import { Assistant } from "./service";

const assistant = new Assistant(openDb(), async (caller) => {
  // Chaque service applique ses droits : un membre n'obtient ici que ce qui est à lui.
  const [{ accounts }, { properties }, { members }, budget, { current }, { pistes }] = await Promise.all([
    callService<{ accounts: Account[] }>("patrimoine", "/snapshot", { caller }),
    callService<{ properties: Property[] }>("immobilier", "/snapshot", { caller }),
    callService<{ members: Member[] }>("identite", "/members", { caller }),
    callService<BudgetData>("budget", "/snapshot", { caller }),
    callService<Advice>("conseil", "/snapshot", { caller }),
    callService<{ pistes: Insight[] }>("conseil", "/pistes", { caller }),
  ]);
  return { data: assemble({ accounts, properties, members, budget }), current, pistes };
});

await startService({
  name: "assistant",
  port: SERVICES.assistant,
  routes: (app) => {
    app.post("/questions", async (req) => assistant.ask(req.caller, (req.body as { messages?: unknown } | null)?.messages));
    app.get("/questions", async (req) => assistant.questions(req.caller, Number((req.query as { before?: string }).before) || undefined));
  },
});

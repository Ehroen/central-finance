import type { Action } from "@/lib/actions";
import { runAction } from "@/lib/server/db";

const ACTIONS = new Set<Action["type"]>([
  "saveStatements", "addAccount", "updateAccount", "deleteAccount", "updateMember", "addMember",
  "setBudgetAmount", "copyBudget", "clearBudget", "setBudgetTarget", "saveSubscription", "deleteSubscription",
  "addTransaction", "deleteTransaction", "saveGoal", "deleteGoal", "resetDemo", "importData",
]);

/** POST /api/actions { action } : applique une modification et l'enregistre dans la base. */
export async function POST(request: Request) {
  let action: Action;
  try {
    action = ((await request.json()) as { action: Action }).action;
  } catch {
    return Response.json({ error: "Requête illisible." }, { status: 400 });
  }
  if (!action || !ACTIONS.has(action.type)) return Response.json({ error: "Action inconnue." }, { status: 400 });
  try {
    runAction(action);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: `Enregistrement impossible (${err instanceof Error ? err.message : "erreur inconnue"}).` }, { status: 500 });
  }
}

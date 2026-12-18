import { AssistantError, askAssistant, type ChatMessage } from "@/lib/server/assistant";

/** POST /api/assistant { memberId, messages } : réponse de l'assistant à la dernière question. */
export async function POST(request: Request) {
  let body: { memberId?: string; messages?: ChatMessage[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Requête illisible." }, { status: 400 });
  }
  const messages = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
  try {
    const reply = await askAssistant(String(body.memberId ?? ""), messages);
    return Response.json(reply);
  } catch (err) {
    if (err instanceof AssistantError) return Response.json({ error: err.message }, { status: err.status });
    return Response.json({ error: `Erreur de l'assistant : ${err instanceof Error ? err.message : "inconnue"}` }, { status: 500 });
  }
}

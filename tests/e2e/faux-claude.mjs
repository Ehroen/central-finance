// Un faux Claude pour les tests de bout en bout : il demande la vue d'ensemble des
// comptes, puis répond avec le patrimoine que l'outil lui a donné.
import { createServer } from "node:http";

const json = (res, body) => res.setHeader("content-type", "application/json").end(JSON.stringify(body));

createServer(async (req, res) => {
  if (req.method === "GET") return json(res, { ok: true });
  let text = "";
  for await (const chunk of req) text += chunk;
  const { model, messages } = JSON.parse(text);
  const message = { id: "msg_faux", type: "message", role: "assistant", model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
  const last = messages.at(-1).content;
  const result = Array.isArray(last) ? last.find((b) => b.type === "tool_result") : undefined;
  if (!result) return json(res, { ...message, stop_reason: "tool_use", content: [{ type: "tool_use", id: "outil_1", name: "vue_ensemble", input: { membre: "foyer" } }] });
  const seen = JSON.parse(typeof result.content === "string" ? result.content : result.content[0].text);
  json(res, { ...message, stop_reason: "end_turn", content: [{ type: "text", text: `Pour ${seen.perimetre}, le patrimoine net est de ${Math.round(seen.patrimoine_net)} euros.` }] });
}).listen(4019, process.env.CF_HOST ?? "127.0.0.1");

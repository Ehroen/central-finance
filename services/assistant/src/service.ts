// Le service assistant sans HTTP : un agent Claude qui répond aux questions de la famille
// avec des outils en lecture seule, et le journal des questions pour l'admin.

import Anthropic from "@anthropic-ai/sdk";
import { HttpError, requireAdmin, type Caller } from "@cf/service-kit";
import type { Db } from "@cf/service-kit/db";
import { systemPrompt } from "./prompt";
import { buildTools, type Dossier } from "./tools";

export const ASSISTANT_MODEL = "claude-opus-5-5";
const HISTORY = 12;
const PAGE = 50;

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Question = { id: number; memberId: string | null; question: string; answer: string; at: string };

/** Ce que l'appelant a le droit de voir, demandé aux autres services en son nom. */
export type DossierOf = (caller: Caller) => Promise<Dossier>;

export class Assistant {
  constructor(
    private readonly conn: Db,
    private readonly dossierOf: DossierOf,
    private readonly claude: () => Anthropic = () => new Anthropic(),
  ) {}

  /** Pose une question au nom de l'appelant, avec l'historique de la conversation. */
  async ask(caller: Caller, input: unknown): Promise<{ answer: string }> {
    if (!caller.memberId || caller.role === "service") throw new HttpError(401, "Aucun membre connecté.");
    const history = conversation(input);
    const dossier = await this.dossierOf(caller).catch((err) => {
      throw err instanceof HttpError ? err : new HttpError(503, "Impossible de réunir tes comptes : un des services de l'application ne répond pas.");
    });
    const asker = dossier.data.members.find((m) => m.id === caller.memberId);
    if (!asker) throw new HttpError(400, "Membre inconnu.");

    const used = new Set<string>();
    let final;
    try {
      final = await this.claude().beta.messages.toolRunner({
        model: ASSISTANT_MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium" },
        // Si un filtre de sécurité refuse la demande, l'API la repasse à un autre modèle.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: systemPrompt(dossier.data, asker),
        messages: history,
        tools: buildTools(this.conn, dossier, asker, used),
        max_iterations: 10,
        thread: false,
      });
    } catch (err) {
      throw readable(err);
    }

    let answer = final.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (final.stop_reason === "refusal") answer = "Je ne peux pas répondre à cette question. Essaie de la formuler autrement.";
    else if (!answer) answer = "Je n'ai pas réussi à formuler une réponse. Peux-tu reposer la question autrement ?";

    this.conn
      .prepare("INSERT INTO assistant_log (member_id, question, answer, tools_used) VALUES (?, ?, ?, ?)")
      .run(asker.id, history.at(-1)!.content, answer, [...used].join(","));
    return { answer };
  }

  /** Le journal, de la question la plus récente à la plus ancienne. before : la suite, après cette question. */
  questions(caller: Caller, before?: number): { questions: Question[]; more: boolean } {
    requireAdmin(caller);
    const rows = this.conn
      .prepare("SELECT * FROM assistant_log WHERE id < ? ORDER BY id DESC LIMIT ?")
      .all(before ?? Number.MAX_SAFE_INTEGER, PAGE + 1) as { id: number; member_id: string | null; question: string; answer: string; created_at: string }[];
    return {
      questions: rows.slice(0, PAGE).map((r) => ({ id: r.id, memberId: r.member_id, question: r.question, answer: r.answer, at: `${r.created_at.replace(" ", "T")}Z` })),
      more: rows.length > PAGE,
    };
  }
}

/** Les derniers messages, en commençant par une question : Claude refuse une conversation qui commence par une réponse. */
function conversation(input: unknown): ChatMessage[] {
  const messages = (Array.isArray(input) ? (input as (Partial<ChatMessage> | null)[]) : [])
    .filter((m): m is ChatMessage => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "")
    .map(({ role, content }) => ({ role, content }))
    .slice(-HISTORY);
  if (messages.at(-1)?.role !== "user") throw new HttpError(400, "Aucune question.");
  return messages.slice(messages.findIndex((m) => m.role === "user"));
}

/** Une erreur de Claude, dite simplement : le message s'affiche tel quel dans la conversation. */
function readable(err: unknown): HttpError {
  const setup =
    "L'assistant n'est pas encore relié à Claude. Sur l'ordinateur qui fait tourner l'appli, lance « ant auth login » (ou mets ANTHROPIC_API_KEY=… dans le fichier .env.local à la racine du projet), puis relance « npm run dev ».";
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new HttpError(503, setup);
  if (err instanceof Anthropic.RateLimitError) return new HttpError(429, "Trop de questions d'un coup : réessaie dans une minute.");
  if (err instanceof Anthropic.APIConnectionError) return new HttpError(503, "Impossible de joindre Claude : vérifie la connexion internet.");
  if (err instanceof Anthropic.APIError && err.status) return new HttpError(502, `Claude a renvoyé une erreur (${err.status}). Réessaie un peu plus tard.`);
  const message = err instanceof Error ? err.message : String(err);
  if (/auth|api key|apikey|credential/i.test(message)) return new HttpError(503, setup);
  return new HttpError(500, `Erreur de l'assistant : ${message}`);
}

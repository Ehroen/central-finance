// Assistant « Poser une question » : un agent Claude qui répond aux questions
// de la famille en lisant la base locale (outils en lecture seule) et les fiches
// d'aide (recherche plein texte FTS5 : la partie « RAG »).
// Chaque membre ne voit que ses comptes ; l'admin peut interroger tout le foyer.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { budgetAmounts, cashflow, goalProgress, goalsOf, incomeFor, split, subscriptionsMonthly, subscriptionsOf, targetsOf, transactionsOf } from "@cf/domain/budget";
import { REGULATED_KINDS, REGULATED_LABELS, type Advice } from "@cf/domain/advice";
import { formatRate } from "@cf/domain/format";
import type { Insight } from "@cf/domain/insights";
import { accountsFor, balanceAt, byCategory, latestMonth, memberLines, previousMonth, shareOf, totals, type Scope } from "@cf/domain/portfolio";
import { BUDGET_CATEGORIES, CATEGORY_LABELS, categoryLabel, monthlyCost, assemble, type BudgetData, type Data, type Member, type Property } from "@cf/domain/types";
import { callService } from "@cf/service-kit";
import { db } from "./db";

export const ASSISTANT_MODEL = "claude-opus-5-5";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AssistantReply = { answer: string; toolsUsed: string[] };

/** Erreur à montrer telle quelle dans la fenêtre de l'assistant. */
export class AssistantError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const round = (v: number) => Math.round(v * 100) / 100;
const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString("fr-FR")} %`;

/** Mots trop courants pour aider la recherche. */
const STOPWORDS = new Set("le la les un une des de du d l au aux et ou en dans sur pour par avec sans ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs je tu il elle on nous vous ils elles me te se qui que quoi quel quelle quels quelles est sont c ca comment pourquoi combien faire fait peut peux puis-je dois est-ce pas plus tres".split(" "));

/** Recherche dans les fiches d'aide (FTS5, accents ignorés), les plus pertinentes d'abord. */
export function searchKnowledge(query: string, limit = 4) {
  const words = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
  if (words.length === 0) return [];
  const match = words.map((w) => `"${w}"*`).join(" OR ");
  return db()
    .prepare(
      `SELECT d.slug, d.title, d.body, d.source FROM knowledge_fts f JOIN knowledge_docs d ON d.id = f.rowid
       WHERE knowledge_fts MATCH ? ORDER BY bm25(knowledge_fts, 5.0, 1.0, 3.0) LIMIT ?`,
    )
    .all(match, limit) as { slug: string; title: string; body: string; source: string | null }[];
}

export function buildTools(data: Data, { current, pistes }: { current: Advice["current"]; pistes: Insight[] }, asker: Member, used: Set<string>) {
  const isAdmin = asker.role === "admin";

  /** Périmètre d'un outil : un non-admin est toujours ramené à lui-même. */
  const resolveScope = (membre?: string): { scope: Scope; label: string; note?: string } => {
    if (!isAdmin) {
      const asked = membre && membre !== "foyer" ? findMember(membre) : undefined;
      const note = (membre === "foyer" || (asked && asked.id !== asker.id)) ? `Accès limité : ${asker.name} ne voit que ses propres comptes.` : undefined;
      return { scope: asker.id, label: asker.name, note };
    }
    if (!membre || membre === "foyer") return { scope: null, label: "tout le foyer" };
    const m = findMember(membre);
    return m ? { scope: m.id, label: m.name } : { scope: null, label: "tout le foyer", note: `Membre « ${membre} » introuvable : réponse pour tout le foyer.` };
  };
  const findMember = (q: string) => {
    const k = q.trim().toLowerCase();
    return data.members.find((m) => m.id === k || m.name.toLowerCase() === k);
  };
  const month = latestMonth(data);
  const asMonth = (m?: string) => (m && /^\d{4}-\d{2}/.test(m) ? `${m.slice(0, 7)}-01` : month);
  const json = (name: string, value: unknown) => {
    used.add(name);
    return JSON.stringify(value);
  };
  const membreParam = z
    .string()
    .optional()
    .describe(isAdmin ? "Prénom ou identifiant du membre, ou « foyer » pour toute la famille (par défaut : tout le foyer)." : "Ignoré : la personne ne voit que ses propres comptes.");

  return [
    betaZodTool({
      name: "vue_ensemble",
      description: "Patrimoine net, actifs, dettes, variation sur un mois et sur un an, et répartition par catégorie (immobilier, livrets, bourse…). À appeler d'abord pour toute question sur « combien j'ai ».",
      inputSchema: z.object({ membre: membreParam }),
      run: ({ membre }) => {
        const { scope, label, note } = resolveScope(membre);
        const t = totals(data, scope);
        return json("vue_ensemble", {
          perimetre: label,
          note,
          mois_du_dernier_releve: month,
          patrimoine_net: round(t.net),
          actifs: round(t.assets),
          dettes: round(t.debts),
          variation_sur_un_mois: round(t.monthDelta),
          variation_sur_un_an: round(t.yearDelta),
          par_categorie: byCategory(data, scope).map((c) => ({ categorie: CATEGORY_LABELS[c.category], valeur: round(c.value), variation_mois: round(c.delta), comptes: c.accounts })),
          par_membre: scope === null ? memberLines(data).map((m) => ({ membre: m.name, patrimoine_net: round(m.net) })) : undefined,
        });
      },
    }),
    betaZodTool({
      name: "liste_comptes",
      description: "Liste des comptes (courants, livrets, PEA, assurance-vie, crypto, biens immobiliers, crédits) avec le dernier solde, la banque, la part détenue, et pour les livrets réglementés le plafond et le taux de remplissage.",
      inputSchema: z.object({ membre: membreParam }),
      run: ({ membre }) => {
        const { scope, label, note } = resolveScope(membre);
        return json("liste_comptes", {
          perimetre: label,
          note,
          mois_du_dernier_releve: month,
          comptes: accountsFor(data, scope).map((a) => {
            const estimation = a.property?.estimates?.at(-1);
            const balance = balanceAt(a, month);
            const reg = a.regulated ? current.rates[a.regulated] : undefined;
            return {
              id: a.id,
              nom: a.name,
              banque: a.institution,
              categorie: CATEGORY_LABELS[a.category],
              solde_total: round(balance),
              part_detenue: shareOf(a, scope),
              valeur_pour_le_perimetre: round(balance * shareOf(a, scope)),
              titulaires: a.owners.map((o) => `${data.members.find((m) => m.id === o.memberId)?.name ?? o.memberId} (${pct(o.share)})`),
              livret_reglemente: reg ? { taux: formatRate(reg.rate), plafond: reg.ceiling, rempli_a: pct(Math.min(1, balance / reg.ceiling)), place_restante: round(Math.max(0, reg.ceiling - balance)) } : undefined,
              bien_immobilier: a.property
                ? { type: a.property.kind, commune: a.property.communeName, surface_m2: a.property.surface, estimation: estimation && { basse: estimation.low, moyenne: estimation.mid, haute: estimation.high, date: estimation.date } }
                : undefined,
            };
          }),
        });
      },
    }),
    betaZodTool({
      name: "historique_compte",
      description: "Évolution mois par mois du solde d'un compte (relevés saisis).",
      inputSchema: z.object({ compte: z.string().describe("Identifiant ou nom du compte, tel que donné par liste_comptes.") }),
      run: ({ compte }) => {
        const k = compte.trim().toLowerCase();
        const scope: Scope = isAdmin ? null : asker.id;
        const account = accountsFor(data, scope).find((a) => a.id === compte || a.name.toLowerCase() === k) ?? accountsFor(data, scope).find((a) => a.name.toLowerCase().includes(k));
        if (!account) return json("historique_compte", { erreur: `Compte « ${compte} » introuvable parmi les comptes accessibles.` });
        return json("historique_compte", { compte: account.name, releves: account.statements.map((s) => ({ mois: s.date, solde: s.balance })) });
      },
    }),
    betaZodTool({
      name: "budget_du_mois",
      description: "Budget d'un mois : revenus, dépenses par catégorie comparées aux plafonds, abonnements, reste à vivre, et répartition besoins / envies / épargne (règle 50/30/20).",
      inputSchema: z.object({ membre: membreParam, mois: z.string().optional().describe("Mois au format AAAA-MM (par défaut : le mois en cours dans les données).") }),
      run: ({ membre, mois }) => {
        const { scope, label, note } = resolveScope(membre);
        const m = asMonth(mois);
        const amounts = budgetAmounts(data, scope, m);
        const targets = targetsOf(data, scope);
        const flow = cashflow(data, scope, m);
        const s = split(data, scope, m);
        return json("budget_du_mois", {
          perimetre: label,
          note,
          mois: m,
          revenus: round(incomeFor(data, scope, m).total),
          depenses_totales: round(flow.spent),
          reste: round(flow.rest),
          depenses_saisies: flow.known,
          par_categorie: BUDGET_CATEGORIES.filter((c) => (amounts[c.id] ?? 0) > 0 || targets[c.id]).map((c) => ({
            categorie: c.label,
            type: c.kind,
            depense: round(amounts[c.id] ?? 0),
            plafond: targets[c.id],
            depassement: targets[c.id] && (amounts[c.id] ?? 0) > targets[c.id]! ? round((amounts[c.id] ?? 0) - targets[c.id]!) : undefined,
          })),
          abonnements_par_mois: round(subscriptionsMonthly(data, scope)),
          regle_50_30_20: { besoins: pct(s.ratios.besoins), envies: pct(s.ratios.envies), epargne: pct(s.ratios.epargne) },
          mois_precedent: previousMonth(m),
        });
      },
    }),
    betaZodTool({
      name: "chercher_mouvements",
      description: "Cherche les dépenses et entrées d'argent saisies (courses, restaurant, salaire…). Filtres facultatifs : texte du libellé ou de la catégorie, mois, type.",
      inputSchema: z.object({
        membre: membreParam,
        texte: z.string().optional().describe("Mot à chercher dans le libellé ou la catégorie, ex. « carrefour », « restaurant »."),
        mois: z.string().optional().describe("Mois au format AAAA-MM. Sans mois : tous les mouvements."),
        type: z.enum(["depense", "revenu"]).optional(),
      }),
      run: ({ membre, texte, mois, type }) => {
        const { scope, label, note } = resolveScope(membre);
        const q = texte?.trim().toLowerCase();
        const list = transactionsOf(data, scope, mois ? asMonth(mois) : undefined)
          .filter((t) => !type || t.type === type)
          .filter((t) => !q || t.label.toLowerCase().includes(q) || categoryLabel(t.category).toLowerCase().includes(q) || t.category.includes(q))
          .sort((a, b) => b.date.localeCompare(a.date));
        const total = list.reduce((s, t) => s + (t.type === "depense" ? -t.amount : t.amount), 0);
        return json("chercher_mouvements", {
          perimetre: label,
          note,
          nombre: list.length,
          solde_des_mouvements: round(total),
          mouvements: list.slice(0, 60).map((t) => ({ date: t.date, libelle: t.label, categorie: categoryLabel(t.category), type: t.type, montant: t.amount, membre: data.members.find((m) => m.id === t.memberId)?.name })),
          tronque: list.length > 60 ? "Seuls les 60 plus récents sont listés." : undefined,
        });
      },
    }),
    betaZodTool({
      name: "abonnements",
      description: "Abonnements et prélèvements récurrents (streaming, téléphone, assurance…) avec leur coût mensuel et annuel et le jour de prélèvement.",
      inputSchema: z.object({ membre: membreParam }),
      run: ({ membre }) => {
        const { scope, label, note } = resolveScope(membre);
        const subs = subscriptionsOf(data, scope);
        return json("abonnements", {
          perimetre: label,
          note,
          total_par_mois: round(subscriptionsMonthly(data, scope)),
          total_par_an: round(subscriptionsMonthly(data, scope) * 12),
          liste: subs.map((s) => ({ nom: s.name, montant: s.amount, frequence: s.frequency, cout_mensuel: round(monthlyCost(s)), jour_de_prelevement: s.day, membre: data.members.find((m) => m.id === s.memberId)?.name })),
        });
      },
    }),
    betaZodTool({
      name: "objectifs_epargne",
      description: "Objectifs d'épargne (vacances, voiture, apport…) : montant visé, déjà épargné, reste, échéance et effort mensuel nécessaire.",
      inputSchema: z.object({ membre: membreParam }),
      run: ({ membre }) => {
        const { scope, label, note } = resolveScope(membre);
        return json("objectifs_epargne", {
          perimetre: label,
          note,
          objectifs: goalsOf(data, scope).map((g) => {
            const p = goalProgress(data, g);
            return { nom: g.name, membre: data.members.find((m) => m.id === g.memberId)?.name, objectif: g.target, epargne: round(p.saved), avancement: pct(p.ratio), reste: round(p.remaining), echeance: g.deadline, mois_restants: p.monthsLeft, a_mettre_de_cote_par_mois: p.perMonth ? round(p.perMonth) : undefined };
          }),
        });
      },
    }),
    betaZodTool({
      name: "pistes",
      description: "Pistes personnalisées calculées par l'application : épargne de précaution, livrets à compléter, argent qui dort, plafonds dépassés, abonnements, avec le gain estimé par an.",
      inputSchema: z.object({ membre: membreParam }),
      run: ({ membre }) => {
        const { scope, label, note } = resolveScope(membre);
        return json("pistes", {
          perimetre: label,
          note,
          pistes: pistes.filter((i) => scope === null || i.memberId === scope).map((i) => ({ titre: i.title, detail: i.detail, gain_estime_par_an: i.yearlyGain ? round(i.yearlyGain) : undefined, membre: data.members.find((m) => m.id === i.memberId)?.name })),
        });
      },
    }),
    betaZodTool({
      name: "taux_reglementes",
      description: "Taux et plafonds actuels du Livret A, du LDDS et du LEP.",
      inputSchema: z.object({}),
      run: () => json("taux_reglementes", { en_vigueur_depuis: current.from, livrets: REGULATED_KINDS.map((k) => ({ livret: REGULATED_LABELS[k], taux: formatRate(current.rates[k].rate), plafond: current.rates[k].ceiling })) }),
    }),
    betaZodTool({
      name: "chercher_fiches",
      description: "Cherche dans les fiches d'aide de l'application (Livret A, LDDS, LEP, PEA, assurance-vie, épargne de précaution, règle 50/30/20, crédit immobilier, estimation d'un bien, mode d'emploi de Central Finance). À utiliser pour toute question « c'est quoi », « comment ça marche » ou « comment faire dans l'appli ».",
      inputSchema: z.object({ recherche: z.string().describe("Mots-clés, ex. « plafond LEP », « assurance-vie fiscalité », « ajouter une dépense ».") }),
      run: ({ recherche }) => {
        const found = searchKnowledge(recherche);
        return json("chercher_fiches", found.length ? { fiches: found.map((f) => ({ titre: f.title, contenu: f.body, source: f.source ?? undefined })) } : { fiches: [], note: "Aucune fiche ne correspond. Réponds avec prudence ou dis que tu ne sais pas." });
      },
    }),
  ];
}

function systemPrompt(data: Data, asker: Member): string {
  const isAdmin = asker.role === "admin";
  const today = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
  return `Tu es l'assistant de Central Finance, l'application qui regroupe les comptes de la famille (comptes courants, livrets, placements, immobilier, crédits, budget).

Tu parles avec ${asker.name}${isAdmin ? ", l'administrateur, qui peut voir les comptes de toute la famille" : ", qui ne voit que ses propres comptes"}. Membres de la famille : ${data.members.map((m) => m.name).join(", ")}.
Nous sommes le ${today}. Les soldes sont saisis à la main chaque mois ; le dernier relevé date de ${latestMonth(data).slice(0, 7)}.

Comment répondre :
- Les personnes qui te posent des questions ne sont pas des spécialistes de la finance (certaines sont les parents de la famille). Réponds en français simple, en phrases courtes, sans jargon ; explique un terme technique si tu dois l'employer.
- Va droit au but : la réponse d'abord, en 2 à 6 phrases ou une courte liste. Pas de longs tableaux.
- Pour toute question sur leurs comptes, leur budget ou leurs objectifs, appelle les outils : ne devine jamais un chiffre. Donne les montants en euros arrondis et précise la date du relevé quand c'est utile.
- Pour une question « c'est quoi » ou « comment ça marche », cherche d'abord dans les fiches d'aide (chercher_fiches) et appuie-toi dessus.
- Si l'information n'est pas dans l'application, dis-le simplement et indique où la saisir si c'est possible.
${isAdmin ? "" : `- ${asker.name} ne peut pas consulter les comptes des autres membres. Si on te le demande, explique gentiment que seul l'administrateur y a accès.\n`}- Tu donnes des informations et des pistes générales, pas un conseil en investissement personnalisé : pour une décision importante (gros placement, crédit, succession), suggère d'en parler à un conseiller.
- Tu ne peux rien modifier : pour saisir ou corriger une somme, indique l'écran de l'application à utiliser (Accueil, Budget, Patrimoine, Pistes, Foyer).`;
}

/** Pose une question à l'assistant au nom d'un membre, avec l'historique de la conversation. */
export async function askAssistant(memberId: string, messages: ChatMessage[]): Promise<AssistantReply> {
  // Chaque service donne sa part : comptes, biens, membres, budget, taux.
  const [{ accounts }, { properties }, { members }, budget, { current }] = await Promise.all([
    callService<{ accounts: Data["accounts"] }>("patrimoine", "/internal/accounts"),
    callService<{ properties: Property[] }>("immobilier", "/internal/properties"),
    callService<{ members: Member[] }>("identite", "/internal/members"),
    callService<BudgetData>("budget", "/internal/budget"),
    callService<Advice>("conseil", "/snapshot"),
  ]);
  const data = assemble({ accounts, properties, members, budget });
  const asker = data.members.find((m) => m.id === memberId);
  if (!asker) throw new AssistantError("Membre inconnu.", 400);
  // Les pistes sont demandées avec les droits de la personne qui pose la question.
  const { pistes } = await callService<{ pistes: Insight[] }>("conseil", "/pistes", { caller: { memberId: asker.id, role: asker.role } });
  const history = messages.filter((m) => m.content.trim()).slice(-12);
  const question = history.at(-1);
  if (!question || question.role !== "user") throw new AssistantError("Aucune question.", 400);

  const used = new Set<string>();
  const client = new Anthropic();
  let final;
  try {
    final = await client.beta.messages.toolRunner({
      model: ASSISTANT_MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      // Si un filtre de sécurité refuse la demande, l'API la repasse à un autre modèle.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: systemPrompt(data, asker),
      messages: history.map((m) => ({ role: m.role, content: m.content })),
      tools: buildTools(data, { current, pistes }, asker, used),
      max_iterations: 10,
      thread: false,
    });
  } catch (err) {
    throw toAssistantError(err);
  }

  let answer = final.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  if (final.stop_reason === "refusal") answer = "Je ne peux pas répondre à cette question. Essaie de la formuler autrement.";
  else if (!answer) answer = "Je n'ai pas réussi à formuler une réponse. Peux-tu reposer la question autrement ?";

  const toolsUsed = [...used];
  db()
    .prepare("INSERT INTO assistant_log (member_id, question, answer, tools_used) VALUES (?, ?, ?, ?)")
    .run(asker.id, question.content, answer, toolsUsed.join(","));
  return { answer, toolsUsed };
}

function toAssistantError(err: unknown): AssistantError {
  const setup =
    "L'assistant n'est pas encore relié à Claude. Sur l'ordinateur qui fait tourner l'appli, lance « ant auth login » (ou mets ANTHROPIC_API_KEY=… dans le fichier .env.local à la racine du projet), puis relance « npm run dev ».";
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new AssistantError(setup, 503);
  if (err instanceof Anthropic.RateLimitError) return new AssistantError("Trop de questions d'un coup : réessaie dans une minute.", 429);
  if (err instanceof Anthropic.APIConnectionError) return new AssistantError("Impossible de joindre Claude : vérifie la connexion internet.", 503);
  if (err instanceof Anthropic.APIError) return new AssistantError(`Claude a renvoyé une erreur (${err.status ?? "?"}). Réessaie un peu plus tard.`, 502);
  const message = err instanceof Error ? err.message : String(err);
  if (/auth|api key|apikey|credential/i.test(message)) return new AssistantError(setup, 503);
  return new AssistantError(`Erreur de l'assistant : ${message}`, 500);
}

"use client";

// Fenêtre « Poser une question » : un bouton flottant ouvre une conversation
// avec l'assistant, qui répond à partir des comptes du membre connecté.

import { useEffect, useId, useRef, useState } from "react";
import { useStore } from "@/lib/store";

type Message = { role: "user" | "assistant"; content: string; error?: boolean };

/** Fond blanc opaque : la fenêtre flotte au-dessus des pages. */
const SOLID = { background: "#FFFFFF" };

const SUGGESTIONS = ["Combien j'ai en tout ?", "Mon Livret A est-il plein ?", "Où part mon argent ce mois-ci ?", "C'est quoi le LEP ?"];

const OPEN_EVENT = "central-finance:assistant";

/** Ouvre la fenêtre de l'assistant (bouton de la barre du haut). */
export function openAssistant() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function AssistantPanel() {
  const { me, isAdmin, dbStatus, dbError, fetchApi } = useStore();
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  // Une conversation par membre : changer de membre ne mélange pas les échanges.
  const messages = threads[me.id] ?? [];

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, pending]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || pending) return;
    const memberId = me.id;
    const history: Message[] = [...messages.filter((m) => !m.error), { role: "user", content: text }];
    setThreads((t) => ({ ...t, [memberId]: [...(t[memberId] ?? []), { role: "user", content: text }] }));
    setInput("");
    setPending(true);
    let reply: Message;
    try {
      const res = await fetchApi("assistant/questions", {
        method: "POST",
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
      });
      const body = (await res.json()) as { answer?: string; error?: string };
      reply = body.answer ? { role: "assistant", content: body.answer } : { role: "assistant", content: body.error ?? "Pas de réponse.", error: true };
    } catch {
      reply = { role: "assistant", content: "Impossible de joindre l'application. Est-ce que « npm run dev » tourne toujours ?", error: true };
    }
    setThreads((t) => ({ ...t, [memberId]: [...(t[memberId] ?? []), reply] }));
    setPending(false);
  }

  return (
    <>
      {dbStatus === "ok" && dbError ? (
        <div role="alert" style={SOLID} className="cf-card fixed inset-x-4 top-4 z-40 mx-auto max-w-xl !rounded-md px-5 py-3 text-[14px] text-[var(--cf-loss)]">
          {dbError}
        </div>
      ) : null}

      {open ? (
        <section
          role="dialog"
          aria-labelledby={titleId}
          style={SOLID}
          className="cf-card fixed bottom-4 right-4 z-40 flex max-h-[min(680px,calc(100dvh-2rem))] w-[min(420px,calc(100vw-2rem))] flex-col !rounded-lg"
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        >
          <header className="flex items-start justify-between gap-3 border-b border-line p-5 pb-4">
            <div>
              <h2 id={titleId} className="font-serif text-[21px] text-ink">
                Poser une question
              </h2>
              <p className="text-[13px] text-muted">
                L&apos;assistant lit {isAdmin ? "les comptes du foyer" : `les comptes de ${me.name}`} pour répondre.
                {isAdmin ? null : " L'administrateur du foyer peut relire les questions posées."}
              </p>
            </div>
            <button type="button" className="cf-button !px-3 !py-1.5" onClick={() => setOpen(false)} aria-label="Fermer">
              ✕
            </button>
          </header>

          <div ref={listRef} className="flex min-h-[180px] flex-1 flex-col gap-3 overflow-y-auto p-5" aria-live="polite">
            {messages.length === 0 ? (
              <div className="flex flex-col gap-3">
                <p className="text-[14px] text-muted">Bonjour {me.name} ! Pose ta question comme tu la dirais à voix haute. Par exemple :</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="cf-button !py-1.5 text-[13px]" onClick={() => ask(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === "user"
                    ? "max-w-[85%] self-end rounded-md rounded-br-sm bg-navy px-4 py-2.5 text-[15px] text-white"
                    : `cf-tile max-w-[92%] self-start whitespace-pre-wrap !rounded-md !rounded-bl-sm px-4 py-2.5 text-[15px] leading-relaxed ${m.error ? "text-[var(--cf-loss)]" : "text-ink"}`
                }
              >
                {m.content}
              </div>
            ))}
            {pending ? (
              <div className="cf-tile self-start !rounded-md px-4 py-2.5 text-[14px] text-muted" role="status">
                L&apos;assistant regarde les comptes…
              </div>
            ) : null}
          </div>

          <form
            className="flex items-end gap-2 border-t border-line p-4"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label htmlFor={`${titleId}-q`} className="sr-only">
              Ta question
            </label>
            <textarea
              id={`${titleId}-q`}
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(input);
                }
              }}
              placeholder="Ex. : combien me reste-t-il ce mois-ci ?"
              className="cf-input resize-none"
            />
            <button type="submit" className="cf-primary shrink-0 px-5 py-3 font-semibold disabled:opacity-50" disabled={pending || !input.trim()}>
              Envoyer
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
}

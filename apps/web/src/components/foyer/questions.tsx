"use client";

// Le journal des questions posées à l'assistant, pour l'admin.

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { PageHeader } from "@/components/ui/page-header";

type Question = { id: number; memberId: string | null; question: string; answer: string; at: string };
type Journal = { questions: Question[]; more: boolean };

const load = (before?: number) => api<Journal>(`assistant/questions${before ? `?before=${before}` : ""}`);
const formatWhen = (at: string) => new Date(at).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

export function Questions() {
  const { isAdmin } = useStore();
  return (
    <main className="flex flex-col gap-6">
      <PageHeader title="Questions posées" subtitle="Ce que la famille a demandé à l'assistant, et ses réponses.">
        <Link href="/foyer" className="cf-button">
          Retour au foyer
        </Link>
      </PageHeader>
      {isAdmin ? <List /> : <p className="cf-card p-7 text-muted">Seul l&apos;administrateur du foyer peut lire cette page.</p>}
    </main>
  );
}

function List() {
  const { data } = useStore();
  const [journal, setJournal] = useState<Journal | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let left = false;
    load().then(
      (j) => {
        if (left) return;
        setJournal(j);
        setError("");
      },
      (err: Error) => !left && setError(err.message),
    );
    return () => {
      left = true;
    };
  }, []);

  async function showMore() {
    if (!journal) return;
    setLoading(true);
    try {
      const next = await load(journal.questions.at(-1)?.id);
      setJournal({ questions: [...journal.questions, ...next.questions], more: next.more });
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  const nameOf = (id: string | null) => data.members.find((m) => m.id === id)?.name ?? "Ancien membre";

  return (
    <>
      {error ? (
        <p role="alert" className="cf-card p-7 text-loss">
          {error}
        </p>
      ) : null}
      {!journal && !error ? (
        <p role="status" className="cf-card p-7 text-muted">
          Chargement…
        </p>
      ) : null}
      {journal?.questions.length === 0 ? <p className="cf-card p-7 text-muted">Personne n&apos;a encore posé de question. Le bouton « Poser une question » est dans le menu.</p> : null}
      {journal?.questions.length ? (
        <ul className="cf-card flex flex-col px-7 py-2">
          {journal.questions.map((q) => (
            <li key={q.id} className="flex flex-col gap-1.5 border-t border-line py-5 first:border-t-0">
              <p className="text-[13px] text-muted">
                <span className="font-semibold text-ink">{nameOf(q.memberId)}</span> · {formatWhen(q.at)}
              </p>
              <p className="font-semibold [overflow-wrap:anywhere]">{q.question}</p>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-muted [overflow-wrap:anywhere]">{q.answer}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {journal?.more ? (
        <button type="button" className="cf-button self-center" onClick={() => void showMore()} disabled={loading}>
          Voir les questions plus anciennes
        </button>
      ) : null}
    </>
  );
}

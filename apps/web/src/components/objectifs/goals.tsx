"use client";

import { useState } from "react";
import { goalProgress, goalsOf } from "@cf/domain/budget";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { balanceAt, latestMonth } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import type { Goal } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";

type Draft = { id?: string; memberId: string; name: string; target: number | ""; saved: number | ""; deadline: string; accountId: string };

/** Objectifs d'épargne : vacances, voiture, travaux… avec le versement mensuel nécessaire. */
export function Goals() {
  const { data, scope, me, isAdmin, saveGoal, deleteGoal } = useStore();
  const goals = goalsOf(data, scope);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adding, setAdding] = useState<{ id: string; amount: number | "" } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const month = latestMonth(data);
  const name = (id: string) => data.members.find((m) => m.id === id)?.name ?? "?";
  const canEdit = (g: Goal) => isAdmin || g.memberId === me.id;
  const blank = (): Draft => ({ memberId: scope ?? me.id, name: "", target: "", saved: "", deadline: "", accountId: "" });
  const savingsAccounts = (memberId: string) =>
    data.accounts.filter((a) => ["epargne-reglementee", "livret", "assurance-vie", "bourse"].includes(a.category) && a.owners.some((o) => o.memberId === memberId));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.name.trim() || !draft.target) return;
    saveGoal({
      id: draft.id,
      memberId: draft.memberId,
      name: draft.name.trim(),
      target: Number(draft.target),
      saved: draft.saved === "" ? 0 : Number(draft.saved),
      deadline: draft.deadline ? `${draft.deadline}-01` : undefined,
      accountId: draft.accountId || undefined,
    });
    setDraft(null);
  };

  return (
    <section aria-labelledby="objectifs" className="glass-panel flex flex-col gap-4 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="objectifs" className="text-[17px] font-semibold">
          Objectifs d&apos;épargne
        </h2>
        <button type="button" className="glass-button" onClick={() => setDraft(blank())}>
          Nouvel objectif
        </button>
      </div>

      {draft ? (
        <form onSubmit={submit} className="grid gap-3 rounded-3xl bg-white/[0.04] p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-[13px] text-muted">Nom</span>
            <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Vacances, voiture, apport…" className="glass-input" />
          </label>
          <MoneyInput label="Montant visé" value={draft.target} onChange={(v) => setDraft({ ...draft, target: v })} />
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">Pour quand (facultatif)</span>
            <input type="month" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} className="glass-input" />
          </label>
          {isAdmin ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">Pour qui</span>
              <select value={draft.memberId} onChange={(e) => setDraft({ ...draft, memberId: e.target.value, accountId: "" })} className="glass-input">
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">Suivre avec un compte</span>
            <select value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })} className="glass-input">
              <option value="">Non, je note les versements</option>
              {savingsAccounts(draft.memberId).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} {a.institution} ({formatEuro(balanceAt(a, month))})
                </option>
              ))}
            </select>
          </label>
          {!draft.accountId ? <MoneyInput label="Déjà mis de côté" value={draft.saved} onChange={(v) => setDraft({ ...draft, saved: v })} /> : null}
          <div className="flex gap-3 sm:col-span-2">
            <button type="submit" className="glass-pill px-6 py-2.5 font-semibold">
              {draft.id ? "Enregistrer" : "Créer l'objectif"}
            </button>
            <button type="button" className="glass-button" onClick={() => setDraft(null)}>
              Annuler
            </button>
          </div>
        </form>
      ) : null}

      {goals.length === 0 && !draft ? <p className="text-sm text-muted">Aucun objectif. Vacances, voiture, travaux : fixe un montant et une date, Central Finance calcule l&apos;effort par mois.</p> : null}

      <ul className="flex flex-col gap-3">
        {goals.map((g) => {
          const p = goalProgress(data, g);
          const done = p.remaining === 0;
          return (
            <li key={g.id} className="glass-tile flex flex-col gap-2.5 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {g.name}
                  {scope === null ? <span className="font-normal text-muted"> · {name(g.memberId)}</span> : null}
                </span>
                <span className="text-sm">
                  <span className="font-semibold">{formatEuro(Math.round(p.saved))}</span>
                  <span className="text-muted"> sur {formatEuro(g.target)}</span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${Math.round(p.ratio * 100)} % atteint`}>
                <div className="h-full rounded-full bg-gradient-to-r from-[#a78bfa] to-[#3ddc97]" style={{ width: `${p.ratio * 100}%` }} />
              </div>
              <span className="text-[13px] text-muted">
                {done
                  ? "Objectif atteint."
                  : `${Math.round(p.ratio * 100)} % · reste ${formatEuro(Math.round(p.remaining))}${p.perMonth ? `, soit ${formatEuro(Math.ceil(p.perMonth))} par mois jusqu'en ${formatMonthLong(g.deadline!)}` : g.deadline ? " · échéance passée" : ""}`}
                {p.account ? ` · suivi avec ${p.account.name}` : ""}
              </span>
              {canEdit(g) ? (
                <div className="flex flex-wrap items-end gap-2">
                  {!g.accountId && adding?.id === g.id ? (
                    <form
                      className="flex items-end gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (adding.amount === "") return;
                        saveGoal({ ...g, saved: Math.max(0, g.saved + Number(adding.amount)) });
                        setAdding(null);
                      }}
                    >
                      <MoneyInput label="Montant versé" hideLabel value={adding.amount} onChange={(v) => setAdding({ id: g.id, amount: v })} placeholder="Montant" allowNegative className="w-36" />
                      <button type="submit" className="glass-pill px-4 py-2.5 text-sm font-semibold">
                        Ajouter
                      </button>
                    </form>
                  ) : !g.accountId ? (
                    <button type="button" className="glass-button !py-1.5 text-[13px]" onClick={() => setAdding({ id: g.id, amount: "" })}>
                      Ajouter un versement
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="glass-button !py-1.5 text-[13px]"
                    onClick={() =>
                      setDraft({ id: g.id, memberId: g.memberId, name: g.name, target: g.target, saved: g.saved, deadline: g.deadline?.slice(0, 7) ?? "", accountId: g.accountId ?? "" })
                    }
                  >
                    Modifier
                  </button>
                  {confirm === g.id ? (
                    <button type="button" className="glass-button !py-1.5 text-[13px] !text-loss" onClick={() => deleteGoal(g.id)}>
                      Confirmer
                    </button>
                  ) : (
                    <button type="button" className="glass-button !py-1.5 text-[13px]" data-tone="danger" onClick={() => setConfirm(g.id)}>
                      Supprimer
                    </button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

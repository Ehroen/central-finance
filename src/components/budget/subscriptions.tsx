"use client";

import { useState } from "react";
import { subscriptionsOf } from "@/lib/budget";
import { formatEuro } from "@/lib/format";
import { insights } from "@/lib/insights";
import { useStore } from "@/lib/store";
import { monthlyCost, SUBSCRIPTION_CATEGORIES, type Subscription, type SubscriptionCategory } from "@/lib/types";
import { Delta } from "@/components/ui/delta";
import { MoneyInput } from "@/components/ui/money-input";

type Draft = { id?: string; memberId: string; name: string; amount: number | ""; frequency: Subscription["frequency"]; category: SubscriptionCategory };

export function Subscriptions() {
  const { data, scope, me, isAdmin, saveSubscription, deleteSubscription } = useStore();
  const subs = subscriptionsOf(data, scope).sort((a, b) => monthlyCost(b) - monthlyCost(a));
  const monthly = subs.reduce((s, x) => s + monthlyCost(x), 0);
  const tips = insights(data, scope).filter((i) => i.topic === "abonnements");
  const [draft, setDraft] = useState<Draft | null>(null);
  const owner = (id: string) => data.members.find((m) => m.id === id)?.name ?? "?";
  const canEdit = (s: Subscription) => isAdmin || s.memberId === me.id;

  const blank = (): Draft => ({ memberId: scope ?? me.id, name: "", amount: "", frequency: "mensuel", category: "streaming" });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.name.trim() || draft.amount === "") return;
    saveSubscription({ ...draft, name: draft.name.trim(), amount: Number(draft.amount) });
    setDraft(null);
  };

  return (
    <section aria-labelledby="abos" className="glass-panel flex flex-col gap-5 p-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="abos" className="text-[17px] font-semibold">
            Abonnements récurrents
          </h2>
          <p className="text-sm text-muted">
            <span className="font-semibold text-white">{formatEuro(Math.round(monthly))} par mois</span>, soit {formatEuro(Math.round(monthly * 12))} par an, pour {subs.length} abonnements.
          </p>
        </div>
        <button type="button" className="glass-pill px-5 py-2.5 font-semibold" onClick={() => setDraft(blank())}>
          Ajouter un abonnement
        </button>
      </div>

      {draft ? (
        <form onSubmit={submit} className="grid gap-4 rounded-3xl bg-white/[0.03] p-5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="text-[13px] text-muted">Nom</span>
            <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="glass-input" placeholder="Netflix, salle de sport…" />
          </label>
          <MoneyInput label="Montant" value={draft.amount} onChange={(v) => setDraft({ ...draft, amount: v })} />
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">Fréquence</span>
            <select value={draft.frequency} onChange={(e) => setDraft({ ...draft, frequency: e.target.value as Draft["frequency"] })} className="glass-input">
              <option value="mensuel">Par mois</option>
              <option value="annuel">Par an</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">Catégorie</span>
            <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as SubscriptionCategory })} className="glass-input">
              {(Object.keys(SUBSCRIPTION_CATEGORIES) as SubscriptionCategory[]).map((c) => (
                <option key={c} value={c}>
                  {SUBSCRIPTION_CATEGORIES[c]}
                </option>
              ))}
            </select>
          </label>
          {isAdmin ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">Payé par</span>
              <select value={draft.memberId} onChange={(e) => setDraft({ ...draft, memberId: e.target.value })} className="glass-input">
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="glass-pill px-6 py-3 font-semibold">
              {draft.id ? "Enregistrer" : "Ajouter"}
            </button>
            <button type="button" className="glass-button" onClick={() => setDraft(null)}>
              Annuler
            </button>
          </div>
        </form>
      ) : null}

      {tips.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {tips.map((t) => (
            <div key={t.id} className="glass-tile flex flex-col gap-1 p-4">
              <span className="text-sm font-semibold">{t.title}</span>
              <span className="text-[13px] leading-relaxed text-muted">
                {t.detail}
                {t.yearlyGain ? (
                  <>
                    {" "}
                    <Delta value={t.yearlyGain} suffix="par an" />
                  </>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-[13px] text-muted">
              <th className="py-2 font-normal">Abonnement</th>
              <th className="py-2 font-normal">Catégorie</th>
              {scope === null ? <th className="py-2 font-normal">Payé par</th> : null}
              <th className="py-2 text-right font-normal">Par mois</th>
              <th className="py-2 text-right font-normal">Par an</th>
              <th className="py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {subs.map((s) => (
              <tr key={s.id} className="border-t border-white/10">
                <td className="py-3 font-semibold">{s.name}</td>
                <td className="py-3 text-muted">{SUBSCRIPTION_CATEGORIES[s.category]}</td>
                {scope === null ? <td className="py-3 text-muted">{owner(s.memberId)}</td> : null}
                <td className="py-3 text-right">{formatEuro2(monthlyCost(s))}</td>
                <td className="py-3 text-right text-muted">{formatEuro(Math.round(monthlyCost(s) * 12))}</td>
                <td className="py-3 text-right">
                  {canEdit(s) ? (
                    <span className="inline-flex gap-2">
                      <button type="button" className="glass-button !px-3 !py-1.5 text-[13px]" onClick={() => setDraft({ ...s })}>
                        Modifier
                      </button>
                      <button type="button" className="glass-button !px-3 !py-1.5 text-[13px]" data-tone="danger" onClick={() => deleteSubscription(s.id)} aria-label={`Supprimer ${s.name}`}>
                        Retirer
                      </button>
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const euro2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatEuro2 = (v: number) => euro2.format(v);

"use client";

import { useMemo, useState } from "react";
import { normalize } from "@cf/domain/estimation";
import { transactionsOf } from "@cf/domain/budget";
import { useStore } from "@/lib/store";
import { categoryLabel, type Transaction } from "@cf/domain/types";
import { Segmented } from "@/components/ui/segmented";

const euro2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** Les mouvements du mois : recherche, filtre, suppression et export. */
export function TransactionsList({ month }: { month: string }) {
  const { data, scope, me, isAdmin, deleteTransaction } = useStore();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"tout" | Transaction["type"]>("tout");
  const [all, setAll] = useState(false);
  const name = (id: string) => data.members.find((m) => m.id === id)?.name ?? "?";

  const list = useMemo(() => {
    const q = normalize(query);
    return transactionsOf(data, scope, month)
      .filter((t) => kind === "tout" || t.type === kind)
      .filter((t) => !q || normalize(`${t.label} ${categoryLabel(t.category)} ${name(t.memberId)}`).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, scope, month, query, kind]);

  const total = list.reduce((s, t) => s + (t.type === "revenu" ? t.amount : -t.amount), 0);

  const exportCsv = () => {
    const rows = [["date", "membre", "type", "categorie", "libelle", "montant"]];
    for (const t of transactionsOf(data, scope).sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([t.date, name(t.memberId), t.type === "revenu" ? "revenu" : "dépense", categoryLabel(t.category), t.label, (t.type === "revenu" ? t.amount : -t.amount).toFixed(2).replace(".", ",")]);
    }
    const csv = "﻿" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "central-finance-mouvements.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-labelledby="mvts" className="glass-panel flex flex-col gap-4 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mvts" className="text-[17px] font-semibold">
          Mouvements du mois
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Filtrer"
            size="sm"
            options={[
              { value: "tout", label: "Tout" },
              { value: "depense", label: "Dépenses" },
              { value: "revenu", label: "Entrées" },
            ]}
            value={kind}
            onChange={setKind}
          />
          <button type="button" className="glass-button" onClick={exportCsv}>
            Exporter (CSV)
          </button>
        </div>
      </div>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un libellé, une catégorie…" aria-label="Rechercher un mouvement" className="glass-input" />
      {list.length === 0 ? (
        <p className="text-sm text-muted">
          {query || kind !== "tout" ? "Aucun mouvement ne correspond." : "Aucun mouvement détaillé ce mois-ci. Ajoute-les au fil de l'eau, ou saisis seulement des totaux par catégorie plus haut."}
        </p>
      ) : (
        <ul className="flex flex-col">
          {(all || query ? list : list.slice(0, 8)).map((t) => {
            const canDelete = isAdmin || t.memberId === me.id;
            return (
              <li key={t.id} className="flex items-center gap-3 border-t border-white/10 py-3 first:border-t-0">
                <span className="w-14 shrink-0 text-[13px] text-muted">{day.format(new Date(t.date))}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{t.label}</span>
                  <span className="text-[13px] text-muted">
                    {categoryLabel(t.category)}
                    {scope === null ? ` · ${name(t.memberId)}` : ""}
                  </span>
                </span>
                <span className={`shrink-0 font-semibold ${t.type === "revenu" ? "text-gain" : ""}`}>
                  {t.type === "revenu" ? "+" : "−"}
                  {euro2.format(t.amount)}
                </span>
                {canDelete ? (
                  <button type="button" className="glass-button !px-3 !py-1.5 text-[13px]" data-tone="danger" onClick={() => deleteTransaction(t.id)} aria-label={`Supprimer ${t.label}`}>
                    Retirer
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 8 && !query ? (
        <button type="button" className="glass-button self-start" onClick={() => setAll((x) => !x)} aria-expanded={all}>
          {all ? "Réduire" : `Voir les ${list.length} mouvements`}
        </button>
      ) : null}
      {list.length > 0 ? (
        <p className="text-right text-sm text-muted">
          {list.length} mouvements · solde <span className={`font-semibold ${total >= 0 ? "text-gain" : "text-loss"}`}>{total >= 0 ? "+" : "−"}{euro2.format(Math.abs(total))}</span>
        </p>
      ) : null}
    </section>
  );
}

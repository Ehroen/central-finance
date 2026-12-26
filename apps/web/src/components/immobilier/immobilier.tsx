"use client";

import { useMemo, useState } from "react";
import { CONDITION_LABELS } from "@cf/domain/estimation";
import { formatEuro, formatMonthLong, formatSignedPercent } from "@cf/domain/format";
import { accountsFor, balanceAt, latestMonth, previousMonth, shareOf, valueAt } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import type { Account, Data } from "@cf/domain/types";
import type { Scope } from "@cf/domain/portfolio";
import { Delta } from "@/components/ui/delta";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";
import { EstimateRange } from "./estimate-range";
import { EstimateHistory } from "./estimate-history";
import { PropertyForm } from "./property-form";
import { PatrimoineNav } from "@/components/ui/patrimoine-nav";

type Line = { account: Account; value: number; loan: number; purchase: number | null };

function lineOf(data: Data, account: Account, scope: Scope, month: string): Line {
  const share = shareOf(account, scope);
  const loanAccount = data.accounts.find((a) => a.id === account.property?.loanAccountId);
  return {
    account,
    value: valueAt(account, scope, month),
    loan: loanAccount ? valueAt(loanAccount, scope, month) : 0,
    purchase: account.property?.purchasePrice ? account.property.purchasePrice * share : null,
  };
}

export function Immobilier() {
  const { data, scope, isAdmin, estimateAll } = useStore();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const month = latestMonth(data);
  const lines = useMemo(
    () => accountsFor(data, scope).filter((a) => a.category === "immobilier").map((a) => lineOf(data, a, scope, month)),
    [data, scope, month],
  );
  const value = lines.reduce((s, l) => s + l.value, 0);
  const loans = lines.reduce((s, l) => s + l.loan, 0);
  const withPurchase = lines.filter((l) => l.purchase !== null);
  const gain = withPurchase.reduce((s, l) => s + l.value - (l.purchase ?? 0), 0);
  const invested = withPurchase.reduce((s, l) => s + (l.purchase ?? 0), 0);

  return (
    <main className="flex flex-col gap-6">
      <PatrimoineNav />
      <PageHeader title="Immobilier" subtitle={`${lines.length} ${lines.length > 1 ? "biens" : "bien"} · valeurs au ${formatMonthLong(month)}`}>
        <ScopePicker />
        {isAdmin && scope === null && lines.length > 1 ? (
          <button
            type="button"
            className="cf-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await estimateAll();
              setBusy(false);
            }}
          >
            {busy ? "Estimation en cours…" : "Réestimer tous les biens"}
          </button>
        ) : null}
        <button type="button" className="cf-primary px-6 py-3 font-semibold" onClick={() => setAdding((x) => !x)} aria-expanded={adding}>
          Ajouter un bien
        </button>
      </PageHeader>

      <section aria-label="Synthèse" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Valeur des biens" value={formatEuro(Math.round(value))} />
        <Tile label="Crédits restants" value={formatEuro(Math.round(loans))} tone={loans < 0 ? "loss" : undefined} />
        <Tile label="Valeur nette" value={formatEuro(Math.round(value + loans))} />
        <Tile
          label="Plus-value latente"
          value={<Delta value={Math.round(gain)} />}
          hint={invested > 0 ? `${formatSignedPercent(gain / invested)} depuis l'achat` : "Prix d'achat non renseigné"}
        />
      </section>

      {adding ? (
        <section aria-label="Nouveau bien" className="cf-card p-5 sm:p-7">
          <h2 className="mb-5 font-serif text-[21px]">Nouveau bien</h2>
          <PropertyForm month={month} onDone={() => setAdding(false)} />
        </section>
      ) : null}

      {lines.length === 0 && !adding ? (
        <section className="cf-card flex flex-col items-start gap-3 p-7">
          <h2 className="font-serif text-[21px]">Aucun bien pour l&apos;instant</h2>
          <p className="text-muted">Ajoute un appartement ou une maison : Central Finance estime sa valeur avec les prix de vente de sa commune.</p>
        </section>
      ) : null}

      {lines.map((l) => (
        <PropertyCard key={l.account.id} line={l} month={month} />
      ))}
    </main>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "loss" }) {
  return (
    <div className="cf-tile flex flex-col gap-1 p-5">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`font-serif text-2xl ${tone === "loss" ? "text-loss" : ""}`}>{value}</span>
      {hint ? <span className="text-[13px] text-muted">{hint}</span> : null}
    </div>
  );
}

function PropertyCard({ line, month }: { line: Line; month: string }) {
  const { data, scope, isAdmin, me, deleteAccount, estimateProperty, saveStatements } = useStore();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { account, value, loan, purchase } = line;
  const p = account.property;
  const share = shareOf(account, scope);
  const prev = previousMonth(month);
  const isNew = !account.statements.some((st) => st.date <= prev);
  const delta = value - valueAt(account, scope, prev);
  const canEdit = isAdmin || account.owners.some((o) => o.memberId === me.id);
  const owners = account.owners.map((o) => data.members.find((m) => m.id === o.memberId)?.name ?? "?").join(" et ");
  const est = p?.estimates?.at(-1);
  const full = balanceAt(account, month);

  const estimateNow = async () => {
    if (!p) return setEditing(true); // rien à estimer sans la surface et la commune
    setBusy(true);
    await estimateProperty(account.id);
    setBusy(false);
  };

  return (
    <section aria-labelledby={`bien-${account.id}`} className="cf-card flex flex-col gap-5 p-5 sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`bien-${account.id}`} className="text-xl font-semibold">
            {account.name}
          </h2>
          <span className="text-[13px] text-muted">
            {p
              ? [p.kind === "maison" ? "Maison" : "Appartement", `${p.surface} m²`, p.rooms ? `${p.rooms} pièces` : null, p.communeName, CONDITION_LABELS[p.condition]]
                  .filter(Boolean)
                  .join(" · ")
              : "Détails à compléter"}
            {` · ${owners}`}
          </span>
        </div>
        <div className="flex flex-col sm:items-end">
          <span className="font-serif text-2xl">{formatEuro(Math.round(value))}</span>
          <span className="text-[13px] text-muted">
            {share < 1 ? `ta part (${Math.round(share * 100)} %)` : ""}
            {share < 1 && !isNew ? " · " : ""}
            {isNew ? (share < 1 ? "" : "Ajouté ce mois") : (
              <>
                <Delta value={Math.round(delta)} /> ce mois
              </>
            )}
          </span>
        </div>
      </header>

      {editing ? (
        <PropertyForm account={account} month={month} onDone={() => setEditing(false)} />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col gap-3">
              {est ? (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[15px] font-semibold">
                      Estimation {formatEuro(est.low)} à {formatEuro(est.high)}
                    </span>
                    <span className="text-[13px] text-muted">{formatEuro(est.pricePerM2)}/m²</span>
                  </div>
                  <EstimateRange low={est.low} mid={est.mid} high={est.high} purchase={p?.purchasePrice} current={full} />
                  <span className="text-[13px] text-muted">
                    Estimée en {formatMonthLong(est.date)} · {est.source}
                    {est.source.startsWith("Terralyse") ? `, ventes ${est.year}` : ""}
                  </span>
                </>
              ) : (
                <div className="flex flex-col items-start gap-2 rounded-lg bg-canvas p-5">
                  <span className="font-semibold">Pas encore estimé</span>
                  <span className="text-sm text-muted">Lance l&apos;estimation : elle part du prix médian au m² des ventes de la commune.</span>
                </div>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Stat label={p?.purchaseYear ? `Achat (${p.purchaseYear})` : "Achat"} value={purchase !== null ? formatEuro(Math.round(purchase)) : "Non renseigné"} />
              <Stat
                label="Plus-value latente"
                value={purchase !== null ? <Delta value={Math.round(value - purchase)} /> : "—"}
                hint={purchase ? formatSignedPercent((value - purchase) / purchase) : undefined}
              />
              <Stat label="Crédit restant" value={loan ? <span className="text-loss">{formatEuro(Math.round(loan))}</span> : "Aucun"} />
              <Stat label="Valeur nette" value={formatEuro(Math.round(value + loan))} hint={value > 0 ? `${Math.round(((value + loan) / value) * 100)} % du bien possédé` : undefined} />
            </dl>
          </div>
          {p?.estimates && p.estimates.length > 1 ? <EstimateHistory estimates={p.estimates} /> : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="cf-primary px-5 py-2.5 text-sm font-semibold" disabled={busy} onClick={estimateNow}>
                {busy ? "Estimation en cours…" : est ? "Mettre à jour l'estimation" : "Estimer ce bien"}
              </button>
              {est && est.mid !== full ? (
                <button type="button" className="cf-button" onClick={() => saveStatements(month, [{ accountId: account.id, balance: est.mid }])}>
                  Retenir {formatEuro(est.mid)} comme valeur
                </button>
              ) : null}
              <button type="button" className="cf-button" onClick={() => setEditing(true)}>
                Modifier
              </button>
              {confirm ? (
                <button type="button" className="cf-button !text-loss" onClick={() => deleteAccount(account.id)}>
                  Confirmer la suppression
                </button>
              ) : (
                <button type="button" className="cf-button" data-tone="danger" onClick={() => setConfirm(true)}>
                  Supprimer
                </button>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-md bg-canvas p-3.5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      {hint ? <dd className="text-[13px] text-muted">{hint}</dd> : null}
    </div>
  );
}

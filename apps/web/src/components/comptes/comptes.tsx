"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { accountsFor, balanceAt, latestMonth, previousMonth, valueAt } from "@cf/domain/portfolio";
import { REGULATED } from "@cf/domain/regulated-rates";
import { useStore } from "@/lib/store";
import { CATEGORY_LABELS, CATEGORY_ORDER, type Account } from "@cf/domain/types";
import { EvolutionChart } from "@/components/dashboard/evolution-chart";
import { Delta } from "@/components/ui/delta";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";
import { AccountForm } from "./account-form";
import { PatrimoineNav } from "@/components/ui/patrimoine-nav";

export function Comptes() {
  const { data, scope } = useStore();
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const month = latestMonth(data);
  const prev = previousMonth(month);
  const accounts = useMemo(() => accountsFor(data, scope), [data, scope]);
  const groups = CATEGORY_ORDER.map((c) => ({ category: c, items: accounts.filter((a) => a.category === c) })).filter((g) => g.items.length > 0);

  return (
    <main className="flex flex-col gap-6">
      <PatrimoineNav />
      <PageHeader title="Comptes" subtitle={`${accounts.length} comptes · soldes au ${formatMonthLong(month)}`}>
        <ScopePicker />
        <button type="button" className="glass-pill px-6 py-3 font-semibold" onClick={() => setAdding((x) => !x)} aria-expanded={adding}>
          Ajouter un compte
        </button>
      </PageHeader>

      {adding ? (
        <section aria-label="Nouveau compte" className="glass-panel p-7">
          <h2 className="mb-4 text-[17px] font-semibold">Nouveau compte</h2>
          <AccountForm month={month} onDone={() => setAdding(false)} />
          <p className="mt-4 text-[13px] text-muted">
            Pour un bien immobilier, passe par la page <Link href="/immobilier" className="underline">Immobilier</Link> : elle estime sa valeur.
          </p>
        </section>
      ) : null}

      {groups.map((g) => {
        const total = g.items.reduce((s, a) => s + valueAt(a, scope, month), 0);
        return (
          <section key={g.category} aria-labelledby={`c-${g.category}`} className="glass-panel flex flex-col p-5 sm:p-7">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 id={`c-${g.category}`} className="text-[17px] font-semibold">
                {CATEGORY_LABELS[g.category]}
              </h2>
              <span className={`font-semibold ${total < 0 ? "text-loss" : ""}`}>{formatEuro(Math.round(total))}</span>
            </div>
            {g.items.map((a) => {
              const now = valueAt(a, scope, month);
              const delta = now - valueAt(a, scope, prev);
              const open = openId === a.id;
              return (
                <div key={a.id} className="border-t border-white/10 first-of-type:border-t-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : a.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 py-3.5 text-left"
                  >
                    <span className="flex flex-col">
                      <span className="font-semibold">{a.name}</span>
                      <span className="text-[13px] text-muted">
                        {a.institution}
                        {a.owners.length > 1 || scope === null ? ` · ${ownersLabel(a, data.members)}` : ""}
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className={`font-semibold ${now < 0 ? "text-loss" : ""}`}>{formatEuro(Math.round(now))}</span>
                      <Delta value={Math.round(delta)} className="text-[13px]" />
                    </span>
                  </button>
                  {open ? <AccountDetail account={a} month={month} onClose={() => setOpenId(null)} /> : null}
                </div>
              );
            })}
            {g.category === "immobilier" ? (
              <Link href="/immobilier" className="glass-button mt-2 self-start">
                Gérer les biens et leur estimation
              </Link>
            ) : null}
          </section>
        );
      })}
    </main>
  );
}

function AccountDetail({ account, month, onClose }: { account: Account; month: string; onClose: () => void }) {
  const { deleteAccount, isAdmin, me } = useStore();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const series = account.statements.map((s) => ({ date: s.date, value: s.balance }));
  const canEdit = isAdmin || account.owners.some((o) => o.memberId === me.id);
  const regulated = account.regulated ? REGULATED[account.regulated] : null;
  const fill = regulated ? Math.min(1, balanceAt(account, month) / regulated.ceiling) : null;

  return (
    <div className="mb-4 flex flex-col gap-4 rounded-3xl bg-white/[0.03] p-4 sm:p-5">
      {editing ? (
        <AccountForm account={account} month={month} onDone={() => setEditing(false)} />
      ) : (
        <>
          {regulated && fill !== null ? (
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-[13px] text-muted">
                <span>
                  {regulated.label} à {new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 1 }).format(regulated.rate)}
                </span>
                <span>
                  {formatEuro(balanceAt(account, month))} sur {formatEuro(regulated.ceiling)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Plafond rempli à ${Math.round(fill * 100)} %`}>
                <div className="h-full rounded-full bg-gain" style={{ width: `${fill * 100}%` }} />
              </div>
            </div>
          ) : null}
          {series.length > 1 ? <EvolutionChart data={series} label="Solde" /> : null}
          <div className="flex flex-col text-sm">
            <span className="mb-1 text-[13px] text-muted">Derniers relevés</span>
            {[...account.statements]
              .reverse()
              .slice(0, 4)
              .map((s) => (
                <div key={s.date} className="flex justify-between border-t border-white/5 py-1.5 first:border-t-0">
                  <span className="text-muted">{formatMonthLong(s.date)}</span>
                  <span>{formatEuro(s.balance)}</span>
                </div>
              ))}
          </div>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Link href="/saisir" className="glass-button">
                Saisir un solde
              </Link>
              <button type="button" className="glass-button" onClick={() => setEditing(true)}>
                Modifier
              </button>
              {confirm ? (
                <button
                  type="button"
                  className="glass-button !text-loss"
                  onClick={() => {
                    deleteAccount(account.id);
                    onClose();
                  }}
                >
                  Confirmer la suppression
                </button>
              ) : (
                <button type="button" className="glass-button" data-tone="danger" onClick={() => setConfirm(true)}>
                  Supprimer
                </button>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function ownersLabel(a: Account, members: { id: string; name: string }[]) {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  if (a.owners.length === 1) return name(a.owners[0].memberId);
  return a.owners.map((o) => `${name(o.memberId)} ${Math.round(o.share * 100)} %`).join(", ");
}

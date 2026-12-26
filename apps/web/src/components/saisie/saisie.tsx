"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatEuro, formatMonthLong } from "@cf/domain/format";
import { accountsFor, balanceAt, latestMonth, nextMonth, previousMonth, type Scope } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import { CATEGORY_LABELS, CATEGORY_ORDER, type Account } from "@cf/domain/types";
import { Delta } from "@/components/ui/delta";
import { MoneyInput } from "@/components/ui/money-input";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";
import { Segmented } from "@/components/ui/segmented";
import { PatrimoineNav } from "@/components/ui/patrimoine-nav";

const MARKET = new Set(["bourse", "crypto", "immobilier"]);

export function Saisie() {
  const { data, scope, me, prefs } = useStore();
  const last = latestMonth(data);
  const monthOptions = [
    { value: last, label: `${cap(formatMonthLong(last))} (corriger)` },
    { value: nextMonth(last), label: `${cap(formatMonthLong(nextMonth(last)))} (nouveau)` },
  ];
  const [month, setMonth] = useState(nextMonth(last));
  const effectiveMonth = monthOptions.some((o) => o.value === month) ? month : monthOptions[1].value;
  const accounts = useMemo(() => accountsFor(data, scope), [data, scope]);
  const whose = scope === null ? "de tout le foyer" : scope === me.id ? "de tes comptes" : `de ${data.members.find((m) => m.id === scope)?.name}`;

  return (
    <main className="flex flex-col gap-6">
      <PatrimoineNav />
      <PageHeader
        title="Saisie du mois"
        subtitle={
          prefs.emptyEntry
            ? `Saisis les soldes ${whose}. Un champ laissé vide garde le solde précédent.`
            : `Mets à jour les soldes ${whose}. Le dernier solde connu est déjà rempli : change seulement ce qui a bougé.`
        }
      >
        <ScopePicker />
      </PageHeader>
      <Segmented label="Mois de la saisie" options={monthOptions} value={effectiveMonth} onChange={setMonth} />
      {accounts.length === 0 ? (
        <div className="glass-panel flex flex-col items-start gap-3 p-7">
          <p className="text-muted">Aucun compte pour l&apos;instant.</p>
          <Link href="/comptes" className="glass-pill px-6 py-3 font-semibold">
            Ajouter un compte
          </Link>
        </div>
      ) : (
        <SaisieForm key={`${effectiveMonth}-${scope ?? "foyer"}-${prefs.emptyEntry}`} accounts={accounts} month={effectiveMonth} scope={scope} />
      )}
    </main>
  );
}

function SaisieForm({ accounts, month, scope }: { accounts: Account[]; month: string; scope: Scope }) {
  const { data, saveStatements, prefs, setPrefs } = useStore();
  const before = previousMonth(month);
  const initial = useMemo(() => {
    const out: Record<string, number | ""> = {};
    for (const a of accounts) {
      const existing = a.statements.find((s) => s.date === month);
      out[a.id] = existing ? existing.balance : prefs.emptyEntry ? "" : balanceAt(a, before);
    }
    return out;
  }, [accounts, month, before, prefs.emptyEntry]);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState<null | { count: number; delta: number }>(null);
  const clearAll = () => {
    setSaved(null);
    setValues(Object.fromEntries(accounts.map((a) => [a.id, ""])));
  };
  const filled = accounts.filter((a) => values[a.id] !== "").length;

  const ownerNames = (a: Account) =>
    a.owners.map((o) => `${data.members.find((m) => m.id === o.memberId)?.name ?? "?"}${o.share < 1 ? ` ${Math.round(o.share * 100)} %` : ""}`).join(", ");

  const groups = CATEGORY_ORDER.map((c) => ({ category: c, items: accounts.filter((a) => a.category === c) })).filter((g) => g.items.length > 0);
  const totalDelta = accounts.reduce((s, a) => s + (values[a.id] === "" ? 0 : Number(values[a.id]) - balanceAt(a, before)), 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const entries = accounts.filter((a) => values[a.id] !== "").map((a) => ({ accountId: a.id, balance: Number(values[a.id]) }));
    saveStatements(month, entries);
    setSaved({ count: entries.length, delta: totalDelta });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="glass-panel flex flex-col gap-4 !rounded-3xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="glass-button" onClick={clearAll}>
            Vider toutes les sommes
          </button>
          <button
            type="button"
            className="glass-button"
            onClick={() => {
              setSaved(null);
              setValues(Object.fromEntries(accounts.map((a) => [a.id, a.statements.find((s) => s.date === month)?.balance ?? balanceAt(a, before)])));
            }}
          >
            Reprendre le mois précédent
          </button>
        </div>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={prefs.emptyEntry}
            onChange={(e) => setPrefs({ emptyEntry: e.target.checked })}
            className="size-5 cursor-pointer accent-[#c084fc]"
          />
          Toujours commencer avec des champs vides
        </label>
      </div>
      {groups.map((g) => (
        <section key={g.category} aria-labelledby={`g-${g.category}`} className="glass-panel flex flex-col gap-1 p-5 sm:p-7">
          <h2 id={`g-${g.category}`} className="mb-2 text-[17px] font-semibold">
            {CATEGORY_LABELS[g.category]}
          </h2>
          {g.items.map((a) => {
            const prev = balanceAt(a, before);
            const v = values[a.id];
            const diff = v === "" ? 0 : Number(v) - prev;
            const unusual = !MARKET.has(a.category) && a.category !== "courant" && prev !== 0 && Math.abs(diff / prev) > 0.2;
            return (
              <div key={a.id} className="grid grid-cols-1 items-center gap-3 border-t border-white/10 py-3.5 first:border-t-0 sm:grid-cols-[1fr_auto_200px_auto]">
                <div className="flex flex-col">
                  <span className="font-semibold">{a.name}</span>
                  <span className="text-[13px] text-muted">
                    {a.institution}
                    {scope === null || a.owners.length > 1 ? ` · ${ownerNames(a)}` : ""}
                  </span>
                </div>
                <div className="flex flex-col text-[13px] sm:items-end">
                  <span className="text-muted">Mois précédent : {formatEuro(prev)}</span>
                  {v === "" ? <span className="text-white/65">à saisir</span> : diff !== 0 ? <Delta value={diff} /> : <span className="text-white/65">inchangé</span>}
                  {unusual ? <span className="text-loss">Écart inhabituel, à vérifier</span> : null}
                </div>
                <MoneyInput
                  label={`Solde ${a.name} ${a.institution}`}
                  hideLabel
                  value={v}
                  allowNegative={a.category === "credit"}
                  onChange={(val) => {
                    setSaved(null);
                    setValues((s) => ({ ...s, [a.id]: val }));
                  }}
                />
                <button
                  type="button"
                  className="glass-button"
                  onClick={() => {
                    setSaved(null);
                    setValues((s) => ({ ...s, [a.id]: prev }));
                  }}
                >
                  Inchangé
                </button>
              </div>
            );
          })}
        </section>
      ))}

      <div className="glass-panel glass-bar sticky bottom-4 flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex flex-col">
          <span className="text-sm text-muted">
            Variation sur {cap(formatMonthLong(month))} · {filled} sur {accounts.length} saisis
          </span>
          <Delta value={Math.round(totalDelta)} className="text-xl" />
        </div>
        <div className="flex items-center gap-3">
          {saved ? (
            <span role="status" className="text-sm text-gain">
              {saved.count} {saved.count > 1 ? "soldes enregistrés" : "solde enregistré"}
            </span>
          ) : null}
          <button type="submit" className="glass-pill px-7 py-3.5 text-base font-semibold">
            Valider la saisie
          </button>
        </div>
      </div>
    </form>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

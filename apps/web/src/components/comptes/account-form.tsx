"use client";

import { useState } from "react";
import { REGULATED } from "@cf/domain/regulated-rates";
import { useStore } from "@/lib/store";
import { CATEGORY_LABELS, CATEGORY_ORDER, type Account, type Category, type Owner, type RegulatedKind } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";
import { OwnersEditor } from "./owners-editor";

type Values = { name: string; institution: string; category: Category; regulated: RegulatedKind | ""; owners: Owner[]; balance: number | "" };

/** Formulaire d'ajout ou de modification d'un compte (hors immobilier, qui a sa page). */
export function AccountForm({ account, month, onDone }: { account?: Account; month: string; onDone: () => void }) {
  const { me, addAccount, updateAccount } = useStore();
  const [v, setV] = useState<Values>({
    name: account?.name ?? "",
    institution: account?.institution ?? "",
    category: account?.category ?? "courant",
    regulated: account?.regulated ?? "",
    owners: account?.owners ?? [{ memberId: me.id, share: 1 }],
    balance: "",
  });
  const set = <K extends keyof Values>(k: K, value: Values[K]) => setV((s) => ({ ...s, [k]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    const base = {
      name: v.name.trim(),
      institution: v.institution.trim(),
      category: v.category,
      regulated: v.category === "epargne-reglementee" && v.regulated ? v.regulated : undefined,
      owners: v.owners,
    };
    if (account) updateAccount(account.id, base);
    else addAccount(base, v.balance === "" ? 0 : Number(v.balance), month);
    onDone();
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted">Nom du compte</span>
        <input required value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Livret A, PEA…" className="glass-input" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted">Établissement</span>
        <input value={v.institution} onChange={(e) => set("institution", e.target.value)} placeholder="Ma banque" className="glass-input" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted">Catégorie</span>
        <select value={v.category} onChange={(e) => set("category", e.target.value as Category)} className="glass-input">
          {CATEGORY_ORDER.filter((c) => c !== "immobilier").map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      {v.category === "epargne-reglementee" ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Type de livret</span>
          <select value={v.regulated} onChange={(e) => set("regulated", e.target.value as RegulatedKind | "")} className="glass-input">
            <option value="">Autre (PEL, CEL, livret jeune…)</option>
            {(Object.keys(REGULATED) as RegulatedKind[]).map((k) => (
              <option key={k} value={k}>
                {REGULATED[k].label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="hidden sm:block" />
      )}
      {!account ? (
        <MoneyInput
          label={v.category === "credit" ? "Capital restant dû (en négatif)" : "Solde actuel"}
          value={v.balance}
          allowNegative={v.category === "credit"}
          onChange={(x) => set("balance", x)}
        />
      ) : null}
      <div className="sm:col-span-2">
        <OwnersEditor value={v.owners} onChange={(o) => set("owners", o)} />
      </div>
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" className="glass-pill px-6 py-3 font-semibold">
          {account ? "Enregistrer" : "Ajouter le compte"}
        </button>
        <button type="button" className="glass-button" onClick={onDone}>
          Annuler
        </button>
      </div>
    </form>
  );
}

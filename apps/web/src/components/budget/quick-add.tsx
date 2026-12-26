"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useToday } from "@/lib/use-today";
import { BUDGET_CATEGORIES, INCOME_CATEGORIES, type Transaction } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";
import { Segmented } from "@/components/ui/segmented";

const euro2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ajout rapide d'une dépense ou d'une entrée d'argent, en quelques secondes. */
export function QuickAdd({ month }: { month: string }) {
  const { data, scope, me, isAdmin, addTransaction } = useStore();
  const today = useToday();
  const [type, setType] = useState<Transaction["type"]>("depense");
  const [amount, setAmount] = useState<number | "">("");
  const [category, setCategory] = useState<Transaction["category"]>("alimentation");
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [memberId, setMemberId] = useState("");
  const [done, setDone] = useState<string | null>(null);

  // Par défaut : aujourd'hui si on regarde le mois en cours, sinon le 1er du mois affiché.
  const defaultDate = today && today.slice(0, 7) === month.slice(0, 7) ? today : month;
  const who = memberId || scope || me.id;
  const categories = type === "depense" ? BUDGET_CATEGORIES : INCOME_CATEGORIES;

  const switchType = (t: Transaction["type"]) => {
    setType(t);
    setCategory(t === "depense" ? "alimentation" : "salaire");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (amount === "" || Number(amount) <= 0) return;
    const cat = categories.find((c) => c.id === category)?.label ?? "";
    addTransaction({ memberId: who, date: date || defaultDate, amount: Number(amount), type, category, label: label.trim() || cat });
    setDone(`${type === "depense" ? "Dépense" : "Entrée d'argent"} de ${euro2.format(Number(amount))} ajoutée`);
    setAmount("");
    setLabel("");
  };

  return (
    <section aria-labelledby="ajout" className="glass-panel flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ajout" className="text-[17px] font-semibold">
          Ajouter un mouvement
        </h2>
        <Segmented
          label="Type de mouvement"
          size="sm"
          options={[
            { value: "depense", label: "Dépense" },
            { value: "revenu", label: "Entrée d'argent" },
          ]}
          value={type}
          onChange={switchType}
        />
      </div>
      <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[150px_1fr_1.3fr_160px_auto]">
        <MoneyInput label="Montant" value={amount} onChange={(v) => (setAmount(v), setDone(null))} placeholder="0" />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Catégorie</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as Transaction["category"])} className="glass-input">
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Libellé (facultatif)</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={type === "depense" ? "Carrefour, plein d'essence…" : "Salaire, prime…"} className="glass-input" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Date</span>
          <input type="date" value={date || defaultDate} onChange={(e) => setDate(e.target.value)} className="glass-input" />
        </label>
        <button type="submit" className="glass-pill h-[46px] px-6 font-semibold">
          Ajouter
        </button>
        {isAdmin && scope === null ? (
          <label className="flex items-center gap-2 text-[13px] text-muted sm:col-span-2 lg:col-span-5">
            Pour
            <select value={who} onChange={(e) => setMemberId(e.target.value)} className="glass-input !w-auto !py-1.5 text-sm">
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </form>
      {done ? (
        <p role="status" className="text-sm text-gain">
          {done}
        </p>
      ) : null}
    </section>
  );
}

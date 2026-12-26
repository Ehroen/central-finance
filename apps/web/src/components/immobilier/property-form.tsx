"use client";

import { useEffect, useMemo, useState } from "react";
import { estimate, CONDITION_LABELS, type CommunePrice } from "@cf/domain/estimation";
import { formatEuro } from "@cf/domain/format";
import { balanceAt } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import type { Account, Owner, PropertyCondition, PropertyDetails } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";
import { OwnersEditor } from "@/components/comptes/owners-editor";
import { CommuneSearch } from "./commune-search";
import { EstimateRange } from "./estimate-range";

type Values = {
  name: string;
  kind: PropertyDetails["kind"];
  place: { name: string; commune?: CommunePrice };
  surface: number | "";
  rooms: number | "";
  condition: PropertyCondition;
  outdoor: boolean;
  poorEnergy: boolean;
  manualPricePerM2: number | "";
  purchasePrice: number | "";
  purchaseYear: number | "";
  loanAccountId: string;
  owners: Owner[];
  /** Valeur retenue ; vide = milieu de l'estimation. */
  value: number | "";
};

/** Ajout ou modification d'un bien, avec l'estimation calculée en direct. */
export function PropertyForm({ account, month, onDone }: { account?: Account; month: string; onDone: () => void }) {
  const { data, me, isAdmin, addAccount, updateAccount, saveStatements, fetchApi } = useStore();
  const p = account?.property;
  const [v, setV] = useState<Values>({
    name: account?.name ?? "",
    kind: p?.kind ?? "appartement",
    place: { name: p?.communeName ?? "", commune: p?.commune },
    surface: p?.surface ?? "",
    rooms: p?.rooms ?? "",
    condition: p?.condition ?? "correct",
    outdoor: p?.outdoor ?? false,
    poorEnergy: p?.poorEnergy ?? false,
    manualPricePerM2: p?.manualPricePerM2 ?? "",
    purchasePrice: p?.purchasePrice ?? "",
    purchaseYear: p?.purchaseYear ?? "",
    loanAccountId: p?.loanAccountId ?? "",
    owners: account?.owners ?? [{ memberId: me.id, share: 1 }],
    value: account ? balanceAt(account, month) : "",
  });
  const set = <K extends keyof Values>(k: K, value: Values[K]) => setV((s) => ({ ...s, [k]: value }));

  // À l'ouverture d'un bien existant, on recharge le prix de sa commune pour une estimation à jour.
  const code = p?.communeCode;
  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    fetchApi(`noyau/communes?q=${encodeURIComponent(code)}`, { signal: controller.signal })
      .then((r) => r.json() as Promise<{ communes: CommunePrice[] }>)
      .then(({ communes }) => {
        const found = communes.find((c) => c.code === code);
        if (found) setV((s) => (s.place.commune?.code === code || !s.place.commune ? { ...s, place: { name: found.name, commune: found } } : s));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [code, fetchApi]);

  const est = useMemo(
    () =>
      estimate(
        { surface: Number(v.surface) || 0, condition: v.condition, outdoor: v.outdoor, poorEnergy: v.poorEnergy },
        { commune: v.place.commune, manualPricePerM2: v.manualPricePerM2 === "" ? null : v.manualPricePerM2 },
      ),
    [v.surface, v.condition, v.outdoor, v.poorEnergy, v.place.commune, v.manualPricePerM2],
  );

  const loans = data.accounts.filter((a) => a.category === "credit" && (isAdmin || a.owners.some((o) => o.memberId === me.id)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const surface = Number(v.surface);
    if (!v.name.trim() || !surface) return;
    const retained = v.value === "" ? (est?.mid ?? 0) : Number(v.value);
    const property: PropertyDetails = {
      kind: v.kind,
      communeCode: v.place.commune?.code,
      communeName: v.place.name.trim(),
      commune: v.place.commune,
      surface,
      rooms: v.rooms === "" ? undefined : Number(v.rooms),
      condition: v.condition,
      outdoor: v.outdoor,
      poorEnergy: v.poorEnergy,
      manualPricePerM2: v.manualPricePerM2 === "" ? undefined : Number(v.manualPricePerM2),
      purchasePrice: v.purchasePrice === "" ? undefined : Number(v.purchasePrice),
      purchaseYear: v.purchaseYear === "" ? undefined : Number(v.purchaseYear),
      loanAccountId: v.loanAccountId || undefined,
      estimate: est
        ? { pricePerM2: est.pricePerM2, low: est.low, mid: est.mid, high: est.high, year: est.year, source: sourceLabel(est.basis), date: month }
        : p?.estimate,
    };
    const base = { name: v.name.trim(), institution: "Bien immobilier", category: "immobilier" as const, owners: v.owners, property };
    if (account) {
      updateAccount(account.id, base);
      if (retained !== balanceAt(account, month)) saveStatements(month, [{ accountId: account.id, balance: retained }]);
    } else addAccount(base, retained, month);
    onDone();
  };

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="grid content-start gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[13px] text-muted">Nom du bien</span>
          <input required value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Appartement Croix-Rousse" className="glass-input" />
        </label>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] text-muted">Type</legend>
          <div className="flex gap-2">
            {(["appartement", "maison"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => set("kind", k)} className="glass-button">
                {k === "appartement" ? "Appartement" : "Maison"}
              </button>
            ))}
          </div>
        </fieldset>
        <CommuneSearch value={v.place} onChange={(place) => set("place", place)} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Surface habitable (m²)</span>
          <input required type="number" min={1} inputMode="decimal" value={v.surface} onChange={(e) => set("surface", e.target.value === "" ? "" : Number(e.target.value))} className="glass-input text-right" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Pièces</span>
          <input type="number" min={1} value={v.rooms} onChange={(e) => set("rooms", e.target.value === "" ? "" : Number(e.target.value))} className="glass-input text-right" />
        </label>
        <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
          <legend className="mb-1.5 text-[13px] text-muted">État</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CONDITION_LABELS) as PropertyCondition[]).map((c) => (
              <button key={c} type="button" aria-pressed={v.condition === c} onClick={() => set("condition", c)} className="glass-button">
                {CONDITION_LABELS[c]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="button" aria-pressed={v.outdoor} onClick={() => set("outdoor", !v.outdoor)} className="glass-button">
            Balcon, terrasse ou jardin
          </button>
          <button type="button" aria-pressed={v.poorEnergy} onClick={() => set("poorEnergy", !v.poorEnergy)} className="glass-button">
            DPE F ou G
          </button>
        </div>
        <MoneyInput label="Prix d'achat" value={v.purchasePrice} onChange={(x) => set("purchasePrice", x)} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">Année d&apos;achat</span>
          <input type="number" min={1950} max={2100} value={v.purchaseYear} onChange={(e) => set("purchaseYear", e.target.value === "" ? "" : Number(e.target.value))} className="glass-input text-right" />
        </label>
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[13px] text-muted">Crédit associé</span>
          <select value={v.loanAccountId} onChange={(e) => set("loanAccountId", e.target.value)} className="glass-input">
            <option value="">Aucun, le bien est payé</option>
            {loans.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({formatEuro(balanceAt(l, month))})
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          <OwnersEditor value={v.owners} onChange={(o) => set("owners", o)} />
        </div>
      </div>

      <aside className="glass-tile flex flex-col gap-4 self-start p-5 sm:p-6" aria-live="polite">
        <h3 className="text-[15px] font-semibold">Estimation</h3>
        {est ? (
          <>
            <div className="flex flex-col">
              <span className="text-4xl font-bold tracking-[-0.03em]">{formatEuro(est.mid)}</span>
              <span className="text-[13px] text-muted">
                Fourchette {formatEuro(est.low)} à {formatEuro(est.high)}
              </span>
            </div>
            <EstimateRange low={est.low} mid={est.mid} high={est.high} purchase={v.purchasePrice === "" ? undefined : Number(v.purchasePrice)} />
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted">Prix de référence</dt>
              <dd>
                {formatEuro(est.basePricePerM2)}/m² ({est.basis === "manuel" ? "saisi" : est.basis === "commune" ? `commune, ${est.year}` : `département, ${est.year}`})
              </dd>
              <dt className="text-muted">Après ajustements</dt>
              <dd>{formatEuro(est.pricePerM2)}/m²</dd>
              {v.place.commune?.evolution2021 != null ? (
                <>
                  <dt className="text-muted">Évolution depuis 2021</dt>
                  <dd className={v.place.commune.evolution2021 < 0 ? "text-loss" : "text-gain"}>
                    {v.place.commune.evolution2021 > 0 ? "+" : ""}
                    {v.place.commune.evolution2021.toLocaleString("fr-FR")} %
                  </dd>
                </>
              ) : null}
            </dl>
          </>
        ) : (
          <p className="text-sm text-muted">Choisis la commune et la surface : l&apos;estimation s&apos;affiche ici. Sans connexion, saisis un prix au m² ci-dessous.</p>
        )}
        <MoneyInput label="Prix au m² connu (facultatif, prioritaire)" value={v.manualPricePerM2} onChange={(x) => set("manualPricePerM2", x)} placeholder="ex. 5 200" />
        <MoneyInput label="Valeur à retenir dans le patrimoine" value={v.value} onChange={(x) => set("value", x)} placeholder={est ? String(est.mid) : ""} />
        {est && v.value !== "" && v.value !== est.mid ? (
          <button type="button" className="glass-button self-start" onClick={() => set("value", est.mid)}>
            Retenir l&apos;estimation ({formatEuro(est.mid)})
          </button>
        ) : null}
        <p className="text-[13px] leading-relaxed text-muted">
          Prix médian des ventes de logements anciens. Source : Terralyse, d&apos;après DVF (DGFiP), Licence Ouverte 2.0. Une estimation indicative, pas une expertise.
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="glass-pill px-6 py-3 font-semibold">
            {account ? "Enregistrer" : "Ajouter le bien"}
          </button>
          <button type="button" className="glass-button" onClick={onDone}>
            Annuler
          </button>
        </div>
      </aside>
    </form>
  );
}

export function sourceLabel(basis: "commune" | "departement" | "manuel") {
  return basis === "manuel" ? "Prix au m² saisi" : basis === "commune" ? "Terralyse (DVF), commune" : "Terralyse (DVF), département";
}

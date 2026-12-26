"use client";

import { useState } from "react";
import { REGULATED_KINDS, REGULATED_LABELS, RULES, RULE_IDS, type RateChange, type RuleId, type Rules } from "@cf/domain/advice";
import { formatDay, formatEuro, formatRate } from "@cf/domain/format";
import type { RegulatedKind } from "@cf/domain/types";
import { useStore } from "@/lib/store";
import { useToday } from "@/lib/use-today";
import { MoneyInput } from "@/components/ui/money-input";

const toPercent = (part: number) => Number((part * 100).toFixed(4));
const toPart = (percent: number) => Number((percent / 100).toFixed(6));

/** Réglages des pistes, pour l'admin : taux des livrets et seuils des règles. */
export function AdviceSettings() {
  const { advice, deleteRates } = useStore();
  const { current, history } = advice;
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <section aria-labelledby="reglages" className="cf-card flex flex-col gap-5 p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="reglages" className="font-serif text-[21px]">
            Taux des livrets
          </h2>
          <p className="text-[13px] text-muted">L&apos;État les révise en général le 1er février et le 1er août. Tu peux saisir un taux annoncé à l&apos;avance : il s&apos;appliquera le jour venu.</p>
        </div>
        {adding ? null : (
          <button type="button" className="cf-button" onClick={() => setAdding(true)}>
            Saisir de nouveaux taux
          </button>
        )}
      </div>

      {adding ? <RatesForm current={current} onDone={() => setAdding(false)} /> : null}

      <ul className="flex flex-col text-sm">
        {[...history].reverse().map((h) => (
          <li key={h.from} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">
                {h.from > current.from ? "À partir du" : "Depuis le"} {formatDay(h.from)}
                {h.from === current.from ? <span className="ml-2 font-normal text-gain">en vigueur</span> : h.from > current.from ? <span className="ml-2 font-normal text-muted">à venir</span> : null}
              </span>
              <span className="text-[13px] text-muted">{REGULATED_KINDS.map((k) => `${REGULATED_LABELS[k]} ${formatRate(h.rates[k].rate)} (${formatEuro(h.rates[k].ceiling)})`).join(" · ")}</span>
            </span>
            {/* Il faut toujours un taux en vigueur : le plus ancien reste. */}
            {h !== history[0] ? (
              <button type="button" className="cf-button !px-3 !py-1.5 text-[13px]" data-tone="danger" onClick={() => void deleteRates(h.from)} aria-label={`Retirer les taux du ${formatDay(h.from)}`}>
                Retirer
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <details>
        <summary className="cursor-pointer text-sm font-semibold">Seuils des pistes</summary>
        <RulesForm key={JSON.stringify(advice.rules)} rules={advice.rules} onSaved={setSaved} />
        {saved ? (
          <p role="status" className="mt-3 text-sm text-gain">
            Seuils enregistrés. Les pistes en tiennent compte.
          </p>
        ) : null}
      </details>
    </section>
  );
}

function RatesForm({ current, onDone }: { current: RateChange; onDone: () => void }) {
  const { saveRates } = useStore();
  const today = useToday();
  const [from, setFrom] = useState("");
  const [values, setValues] = useState(
    () => Object.fromEntries(REGULATED_KINDS.map((k) => [k, { rate: toPercent(current.rates[k].rate), ceiling: current.rates[k].ceiling }])) as Record<RegulatedKind, { rate: number | ""; ceiling: number | "" }>,
  );
  const set = (k: RegulatedKind, patch: Partial<{ rate: number | ""; ceiling: number | "" }>) => setValues((v) => ({ ...v, [k]: { ...v[k], ...patch } }));
  const complete = from !== "" && REGULATED_KINDS.every((k) => values[k].rate !== "" && Number(values[k].ceiling) > 0);

  return (
    <form
      className="flex flex-col gap-4 rounded-lg bg-canvas p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!complete) return;
        const saved = await saveRates({ from, rates: Object.fromEntries(REGULATED_KINDS.map((k) => [k, { rate: toPart(Number(values[k].rate)), ceiling: Number(values[k].ceiling) }])) as RateChange["rates"] });
        if (saved) onDone();
      }}
    >
      <label className="flex flex-col gap-1.5 sm:w-64">
        <span className="text-[13px] text-muted">À partir du</span>
        <input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input" />
      </label>
      <div className="grid gap-4 lg:grid-cols-3">
        {REGULATED_KINDS.map((k) => (
          <fieldset key={k} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{REGULATED_LABELS[k]}</legend>
            <div className="grid grid-cols-2 gap-3">
              <MoneyInput label="Taux" unit="%" value={values[k].rate} onChange={(rate) => set(k, { rate })} />
              <MoneyInput label="Plafond" value={values[k].ceiling} onChange={(ceiling) => set(k, { ceiling })} />
            </div>
          </fieldset>
        ))}
      </div>
      {from && today && from > today ? <p className="text-[13px] text-muted">Ces taux s&apos;appliqueront tout seuls à partir du {formatDay(from)}.</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="cf-primary px-6 py-3 font-semibold" disabled={!complete}>
          Enregistrer les taux
        </button>
        <button type="button" className="cf-button" onClick={onDone}>
          Annuler
        </button>
      </div>
    </form>
  );
}

function RulesForm({ rules, onSaved }: { rules: Rules; onSaved: (saved: boolean) => void }) {
  const { saveRules } = useStore();
  const shown = (id: RuleId, value: number) => (RULES[id].unit === "part" ? toPercent(value) : value);
  const [values, setValues] = useState(() => Object.fromEntries(RULE_IDS.map((id) => [id, shown(id, rules[id])])) as Record<RuleId, number | "">);
  const complete = RULE_IDS.every((id) => values[id] !== "");

  return (
    <form
      className="mt-4 flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!complete) return;
        const saved = await saveRules(Object.fromEntries(RULE_IDS.map((id) => [id, RULES[id].unit === "part" ? toPart(Number(values[id])) : Number(values[id])])) as Rules);
        onSaved(saved);
      }}
    >
      <p className="text-[13px] text-muted">Une piste apparaît quand un de ces seuils est franchi. Ils valent pour tout le foyer.</p>
      <div className="grid items-end gap-4 sm:grid-cols-2">
        {RULE_IDS.map((id) => (
          <MoneyInput key={id} label={RULES[id].label} unit={RULES[id].unit === "part" ? "%" : "€"} value={values[id]} onChange={(value) => setValues((v) => ({ ...v, [id]: value }))} />
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="cf-primary px-6 py-3 font-semibold" disabled={!complete}>
          Enregistrer les seuils
        </button>
        <button type="button" className="cf-button" onClick={() => setValues(Object.fromEntries(RULE_IDS.map((id) => [id, shown(id, RULES[id].initial)])) as Record<RuleId, number>)}>
          Remettre les valeurs d&apos;origine
        </button>
      </div>
    </form>
  );
}

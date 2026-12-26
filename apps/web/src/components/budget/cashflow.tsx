"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { cashflow } from "@cf/domain/budget";
import { formatEuro, formatMonthLong, formatMonthShort } from "@cf/domain/format";
import { useStore } from "@/lib/store";

/** Flux du mois : ce qui entre, ce qui sort, ce qui reste ; et la tendance sur 6 mois. */
export function Cashflow({ month, months }: { month: string; months: string[] }) {
  const { data, scope } = useStore();
  const f = cashflow(data, scope, month);
  const history = months.map((m) => {
    const c = cashflow(data, scope, m);
    return { date: m, revenus: Math.round(c.income), depenses: c.known ? Math.round(c.spent) : null };
  });
  const rate = f.income > 0 ? f.rest / f.income : 0;

  return (
    <section aria-labelledby="flux" className="glass-panel flex flex-col gap-5 p-5 sm:p-7">
      <h2 id="flux" className="text-[17px] font-semibold">
        Flux de {formatMonthLong(month)}
      </h2>
      <div className="grid grid-cols-3 gap-3">
        <Tile label="Entrées" value={formatEuro(Math.round(f.income))} tone="gain" hint={f.incomeDeclared > 0 ? `dont ${formatEuro(f.incomeDeclared)} de revenu habituel` : "saisies ce mois"} />
        <Tile label="Dépenses" value={formatEuro(Math.round(f.spent))} hint="abonnements compris" />
        <Tile
          label="Reste"
          value={`${f.rest < 0 ? "−" : ""}${formatEuro(Math.abs(Math.round(f.rest)))}`}
          tone={f.rest < 0 ? "loss" : undefined}
          hint={f.income > 0 ? `${Math.round(rate * 100)} % des entrées` : undefined}
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-4 text-[13px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-gain" /> Entrées
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#c084fc]" /> Dépenses
          </span>
        </div>
        <div className="h-[150px]" role="img" aria-label="Entrées et dépenses des 6 derniers mois">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={history} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={3}>
              <XAxis dataKey="date" tickFormatter={formatMonthShort} tick={{ fill: "rgba(255,255,255,0.7)", fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.05)" }}
                contentStyle={{ background: "rgba(20,14,30,0.95)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 14, color: "#fff" }}
                labelFormatter={(d) => formatMonthLong(String(d))}
                formatter={(v, n) => [v === null ? "non saisi" : formatEuro(Number(v)), n === "revenus" ? "Entrées" : "Dépenses"]}
              />
              <Bar dataKey="revenus" radius={[5, 5, 5, 5]} fill="#3ddc97" fillOpacity={0.85} />
              <Bar dataKey="depenses" radius={[5, 5, 5, 5]} fill="#c084fc" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "gain" | "loss" }) {
  return (
    <div className="glass-tile flex min-w-0 flex-col gap-1 p-3.5 sm:p-4">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`text-base font-bold tracking-[-0.02em] sm:text-2xl ${tone === "gain" ? "text-gain" : tone === "loss" ? "text-loss" : ""}`}>{value}</span>
      {hint ? <span className="text-[12px] leading-snug text-muted sm:text-[13px]">{hint}</span> : null}
    </div>
  );
}

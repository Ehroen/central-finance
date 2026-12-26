"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { Slice } from "@cf/domain/budget";
import { formatEuro } from "@cf/domain/format";

/** La roue budgétaire : un anneau par poste de dépense, l'épargne en vert. */
export function BudgetWheel({ slices, income, spent }: { slices: Slice[]; income: number; spent: number }) {
  if (slices.length === 0) {
    return <p className="py-16 text-center text-muted">Aucune dépense saisie pour ce mois.</p>;
  }
  return (
    <div className="relative h-[300px] w-full" role="img" aria-label={`Répartition du budget : ${formatEuro(spent)} dépensés sur ${formatEuro(income)} de revenu`}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="92%" paddingAngle={2} cornerRadius={6} stroke="none" isAnimationActive={false}>
            {slices.map((s) => (
              <Cell key={s.id} fill={s.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ background: "#FFFFFF", border: "1px solid #E6E8EC", borderRadius: 6, color: "#0E1E3A", boxShadow: "0 8px 24px rgba(14,30,58,0.08)" }}
            itemStyle={{ color: "#0E1E3A" }}
            formatter={(v, name) => [formatEuro(Number(v)), String(name)]}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[13px] text-muted">Dépensé</span>
        <span className="font-serif text-3xl">{formatEuro(spent)}</span>
        <span className="text-[13px] text-muted">sur {formatEuro(income)}</span>
      </div>
    </div>
  );
}

"use client";

import { useId } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatEuro, formatMonthLong, formatMonthShort } from "@cf/domain/format";

type Point = { date: string; value: number };

export function EvolutionChart({ data, label = "Patrimoine net" }: { data: Point[]; label?: string }) {
  const gradientId = `cf-area-${useId().replace(/:/g, "")}`;
  if (data.length === 0) return null;
  const rising = data.length > 1 && data[data.length - 1].value >= data[0].value;
  const color = rising ? "#3ddc97" : "#f87171";
  const min = Math.min(...data.map((d) => d.value));
  const max = Math.max(...data.map((d) => d.value));
  const pad = Math.max((max - min) * 0.15, 1000);

  return (
    <div className="h-[200px] w-full shrink-0 lg:h-auto lg:min-h-[200px] lg:flex-1" role="img" aria-label={`Évolution ${label.toLowerCase()}, de ${formatEuro(data[0].value)} à ${formatEuro(data[data.length - 1].value)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="date"
            tickFormatter={formatMonthShort}
            tick={{ fill: "rgba(255,255,255,0.6)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis hide domain={[min - pad, max + pad]} />
          <Tooltip
            cursor={{ stroke: "rgba(255,255,255,0.25)" }}
            contentStyle={{
              background: "rgba(20,14,30,0.85)",
              border: "1px solid rgba(255,255,255,0.18)",
              borderRadius: 14,
              backdropFilter: "blur(16px)",
              color: "#fff",
            }}
            labelFormatter={(d) => formatMonthLong(String(d))}
            formatter={(v) => [formatEuro(Number(v)), label]}
          />
          <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} fill={`url(#${gradientId})`} activeDot={{ r: 5, fill: color, stroke: "#07050b", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

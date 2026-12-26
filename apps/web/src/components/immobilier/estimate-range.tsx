import { formatEuro } from "@cf/domain/format";

/** Fourchette d'estimation, avec le prix d'achat et la valeur retenue pour comparer. */
export function EstimateRange({ low, mid, high, purchase, current }: { low: number; mid: number; high: number; purchase?: number; current?: number }) {
  const points = [low, high, purchase, current].filter((x): x is number => typeof x === "number" && x > 0);
  const min = Math.min(...points) * 0.94;
  const max = Math.max(...points) * 1.06;
  const pos = (x: number) => `${((x - min) / (max - min)) * 100}%`;
  const label = `Estimation entre ${formatEuro(low)} et ${formatEuro(high)}${purchase ? `, achat à ${formatEuro(purchase)}` : ""}${current ? `, valeur retenue ${formatEuro(current)}` : ""}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-9" role="img" aria-label={label}>
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-track" />
        <div
          className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-navy/25"
          style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})` }}
        />
        <div className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-navy" style={{ left: pos(mid) }} />
        {purchase ? <Marker left={pos(purchase)} color="bg-ink/60" /> : null}
        {current ? <Marker left={pos(current)} color="bg-gain" /> : null}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded-full bg-navy/25" /> Fourchette
        </span>
        {purchase ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-ink/60" /> Achat
          </span>
        ) : null}
        {current ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-gain" /> Valeur retenue
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Marker({ left, color }: { left: string; color: string }) {
  return <div className={`absolute top-0 h-full w-0.5 -translate-x-1/2 rounded-full ${color}`} style={{ left }} />;
}

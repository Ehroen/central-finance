import { formatEuro, formatMonthLong } from "@cf/domain/format";
import type { PropertyEstimate } from "@cf/domain/types";
import { Delta } from "@/components/ui/delta";

/** Les estimations d'un bien, mois par mois, de la plus récente à la plus ancienne. */
export function EstimateHistory({ estimates }: { estimates: PropertyEstimate[] }) {
  const rows = estimates.map((e, i) => ({ ...e, change: i > 0 ? e.mid - estimates[i - 1].mid : null })).reverse();
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold">Historique des estimations ({estimates.length})</summary>
      <table className="mt-3 w-full max-w-xl text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[13px] text-muted">
            <th scope="col" className="py-2 font-normal">Mois</th>
            <th scope="col" className="py-2 text-right font-normal">Estimation</th>
            <th scope="col" className="hidden py-2 text-right font-normal sm:table-cell">Prix au m²</th>
            <th scope="col" className="py-2 text-right font-normal">Écart</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.date} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 text-left font-normal">{formatMonthLong(e.date)}</th>
              <td className="py-2 text-right font-semibold">{formatEuro(e.mid)}</td>
              <td className="hidden py-2 text-right text-muted sm:table-cell">{formatEuro(e.pricePerM2)}</td>
              <td className="py-2 text-right">{e.change === null ? <span className="text-muted">—</span> : <Delta value={e.change} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

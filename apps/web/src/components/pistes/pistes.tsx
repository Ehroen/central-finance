"use client";

import { formatEuro, formatRate } from "@cf/domain/format";
import { insights, TOPIC_LABELS, type InsightTopic } from "@cf/domain/insights";
import { RATES_AS_OF, REGULATED } from "@cf/domain/regulated-rates";
import { useStore } from "@/lib/store";
import { Delta } from "@/components/ui/delta";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";

const TOPICS: InsightTopic[] = ["epargne", "placement", "budget", "abonnements"];

export function Pistes() {
  const { data, scope } = useStore();
  const all = insights(data, scope);
  const totalGain = all.reduce((s, i) => s + (i.yearlyGain ?? 0), 0);

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        title="Pistes"
        subtitle={
          <>
            {all.length} pistes calculées à partir du revenu, du budget, des abonnements et des soldes.
            {totalGain > 0 ? (
              <>
                {" "}
                Jusqu&apos;à <Delta value={totalGain} suffix="par an" /> à la clé.
              </>
            ) : null}
          </>
        }
      >
        <ScopePicker />
      </PageHeader>

      {TOPICS.map((topic) => {
        const items = all.filter((i) => i.topic === topic);
        if (items.length === 0) return null;
        return (
          <section key={topic} aria-labelledby={`t-${topic}`} className="glass-panel flex flex-col gap-3 p-7">
            <h2 id={`t-${topic}`} className="text-[17px] font-semibold">
              {TOPIC_LABELS[topic]}
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((i) => (
                <article key={i.id} className="glass-tile flex flex-col gap-1.5 p-4">
                  <h3 className="font-semibold">{i.title}</h3>
                  <p className="text-[13px] leading-relaxed text-muted">
                    {i.detail}
                    {i.yearlyGain ? (
                      <>
                        {" "}
                        <Delta value={i.yearlyGain} suffix="par an" />
                      </>
                    ) : null}
                  </p>
                </article>
              ))}
            </div>
          </section>
        );
      })}

      <section aria-labelledby="taux" className="glass-panel flex flex-col gap-3 p-7 text-sm">
        <h2 id="taux" className="text-[17px] font-semibold">
          Taux utilisés
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {Object.values(REGULATED).map((r) => (
            <div key={r.label} className="glass-tile flex flex-col gap-1 p-4">
              <span className="text-muted">{r.label}</span>
              <span className="text-xl font-semibold">{formatRate(r.rate)}</span>
              <span className="text-[13px] text-muted">plafond {formatEuro(r.ceiling)}</span>
            </div>
          ))}
        </div>
        <p className="text-[13px] text-muted">
          Taux en vigueur depuis le {new Date(RATES_AS_OF).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} (
          <a className="underline" href="https://www.info.gouv.fr/public/index.php/actualite/augmentation-du-taux-du-livret-a-a-compter-du-1er-aout-2026" target="_blank" rel="noreferrer">
            source
          </a>
          ). Ce sont des pistes informatives, pas des conseils en investissement personnalisés.
        </p>
      </section>
    </main>
  );
}

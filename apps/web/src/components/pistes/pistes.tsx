"use client";

import { REGULATED_KINDS, REGULATED_LABELS, type RateChange } from "@cf/domain/advice";
import { formatDay, formatEuro, formatRate } from "@cf/domain/format";
import { TOPIC_LABELS, type InsightTopic } from "@cf/domain/insights";
import { useStore } from "@/lib/store";
import { Delta } from "@/components/ui/delta";
import { PageHeader } from "@/components/ui/page-header";
import { ScopePicker } from "@/components/ui/scope-picker";

const TOPICS: InsightTopic[] = ["epargne", "placement", "budget", "abonnements"];

export function Pistes() {
  const { pistes: all, advice, isAdmin } = useStore();
  const { current, history } = advice;
  const next = history.find((h) => h.from > current.from);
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
          <section key={topic} aria-labelledby={`t-${topic}`} className="cf-card flex flex-col gap-3 p-7">
            <h2 id={`t-${topic}`} className="font-serif text-[21px]">
              {TOPIC_LABELS[topic]}
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((i) => (
                <article key={i.id} className="cf-tile flex flex-col gap-1.5 p-4">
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

      <section aria-labelledby="taux" className="cf-card flex flex-col gap-3 p-7 text-sm">
        <h2 id="taux" className="font-serif text-[21px]">
          Taux utilisés
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {REGULATED_KINDS.map((k) => (
            <div key={k} className="cf-tile flex flex-col gap-1 p-4">
              <span className="text-muted">{REGULATED_LABELS[k]}</span>
              <span className="text-xl font-semibold">{formatRate(current.rates[k].rate)}</span>
              <span className="text-[13px] text-muted">plafond {formatEuro(current.rates[k].ceiling)}</span>
            </div>
          ))}
        </div>
        <p className="text-[13px] text-muted">
          Taux en vigueur depuis le {formatDay(current.from)}
          {current.source ? (
            <>
              {" ("}
              <a className="underline" href={current.source} target="_blank" rel="noreferrer">
                source
              </a>
              )
            </>
          ) : null}
          . {next ? `À partir du ${formatDay(next.from)} : ${summary(next)}. ` : null}
          {isAdmin ? "Tu peux les mettre à jour dans Foyer. " : null}Ce sont des pistes informatives, pas des conseils en investissement personnalisés.
        </p>
      </section>
    </main>
  );
}

const summary = ({ rates }: RateChange) => REGULATED_KINDS.map((k) => `${REGULATED_LABELS[k]} ${formatRate(rates[k].rate)}`).join(", ");

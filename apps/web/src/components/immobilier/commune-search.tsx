"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { formatEuro } from "@cf/domain/format";
import type { CommunePrice } from "@cf/domain/estimation";

type Props = {
  value: { name: string; commune?: CommunePrice };
  onChange: (value: { name: string; commune?: CommunePrice }) => void;
};

/** Recherche d'une commune, avec son prix médian au m² (Terralyse, d'après DVF). */
export function CommuneSearch({ value, onChange }: Props) {
  const { fetchApi } = useStore();
  const id = useId();
  const [results, setResults] = useState<CommunePrice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const query = useRef(value.name);

  useEffect(() => {
    const q = value.name.trim();
    if (value.commune || q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchApi(`noyau/communes?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const body = (await res.json()) as { communes: CommunePrice[]; error?: string };
        setResults(body.communes ?? []);
        setError(body.error ?? null);
        setOpen(true);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setError("Recherche impossible pour le moment. Tu peux saisir un prix au m² à la main.");
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value.name, value.commune, fetchApi]);

  const pick = (c: CommunePrice) => {
    query.current = c.name;
    onChange({ name: c.name, commune: c });
    setOpen(false);
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted">
        Commune
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        required
        value={value.name}
        placeholder="Lyon, Caluire-et-Cuire…"
        onChange={(e) => onChange({ name: e.target.value })}
        onFocus={() => results.length > 0 && !value.commune && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="glass-input"
      />
      {value.commune ? (
        <span className="text-[13px] text-muted">
          {value.commune.pricePerM2
            ? `${formatEuro(value.commune.pricePerM2)}/m² en ${value.commune.year} · ${value.commune.sales} ventes`
            : `Moins de 5 ventes : prix du département (${value.commune.departementPricePerM2 ? formatEuro(value.commune.departementPricePerM2) : "inconnu"}/m²)`}
        </span>
      ) : loading ? (
        <span className="text-[13px] text-muted">Recherche…</span>
      ) : error ? (
        <span className="text-[13px] text-loss">{error}</span>
      ) : null}
      {open && results.length > 0 ? (
        <ul id={`${id}-list`} role="listbox" className="absolute top-full z-20 mt-2 flex max-h-72 w-full flex-col overflow-y-auto rounded-2xl border border-white/15 bg-[#1a1026]/95 p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl">
          {results.map((c) => (
            <li key={c.code} role="none">
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"
              >
                <span className="flex flex-col">
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-[13px] text-muted">{c.departement}</span>
                </span>
                <span className="text-sm">{c.pricePerM2 ? `${formatEuro(c.pricePerM2)}/m²` : "peu de ventes"}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

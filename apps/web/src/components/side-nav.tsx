"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { openAssistant } from "@/components/assistant/assistant-panel";
import { useStore } from "@/lib/store";

const LINKS = [
  { href: "/", label: "Accueil", match: ["/"] },
  { href: "/budget", label: "Budget", match: ["/budget"] },
  {
    href: "/comptes",
    label: "Patrimoine",
    match: ["/comptes", "/immobilier", "/saisir"],
  },
  { href: "/pistes", label: "Pistes", match: ["/pistes"] },
  { href: "/foyer", label: "Foyer", match: ["/foyer"] },
];

/**
 * Menu bleu nuit : colonne à gauche sur ordinateur, bandeau en haut sur téléphone.
 * Il porte aussi le bouton de l'assistant et le choix du profil connecté.
 */
export function SideNav() {
  const pathname = usePathname();
  const { data, me, setMe } = useStore();
  return (
    <aside className="z-20 bg-navy text-[#d8dde6] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:gap-9 lg:px-5 lg:py-8">
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4 lg:block lg:p-0 lg:px-1">
        <Link href="/" className="font-serif text-[22px] text-white">
          Central Finance
        </Link>
        <div aria-hidden="true" className="mt-3.5 hidden h-px w-8 bg-gold lg:block" />
        <button type="button" onClick={openAssistant} className="rounded border border-white/25 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 lg:hidden">
          Question
        </button>
      </div>

      <nav aria-label="Navigation principale" className="flex gap-0.5 overflow-x-auto px-3 pb-2 lg:flex-col lg:overflow-visible lg:p-0">
        {LINKS.map((l) => {
          const active = l.href === "/" ? pathname === "/" : l.match.some((m) => pathname.startsWith(m));
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 whitespace-nowrap rounded px-2.5 py-2.5 text-sm transition-colors lg:px-3.5 lg:py-3 lg:text-[15px] ${
                active ? "bg-white/10 font-medium text-white" : "text-[#b7c0cf] hover:bg-white/5 hover:text-white"
              }`}
            >
              <span aria-hidden="true" className={`hidden size-1.5 rounded-full lg:inline-block ${active ? "bg-gold" : "bg-transparent"}`} />
              {l.label}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={openAssistant}
        className="mx-1 hidden items-center justify-center gap-2 rounded border border-white/25 px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10 lg:flex"
      >
        Poser une question
      </button>

      <label className="flex items-center gap-2 border-t border-white/10 px-5 py-3 text-sm lg:mt-auto lg:flex-col lg:items-stretch lg:gap-1.5 lg:px-1 lg:pb-0 lg:pt-5">
        <span className="text-[#9aa6b8]">Connecté en tant que</span>
        <select
          value={me.id}
          onChange={(e) => setMe(e.target.value)}
          className="min-w-0 flex-1 cursor-pointer rounded border border-white/20 bg-white/5 px-2.5 py-2 font-medium text-white [&>option]:text-ink"
        >
          {data.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.role === "admin" ? " (admin)" : ""}
            </option>
          ))}
        </select>
      </label>
    </aside>
  );
}

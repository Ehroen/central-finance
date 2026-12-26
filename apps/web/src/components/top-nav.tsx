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

export function TopNav() {
  const pathname = usePathname();
  const { me, dbStatus, logout } = useStore();
  return (
    <nav
      aria-label="Navigation principale"
      className="flex flex-wrap items-center justify-between gap-4"
    >
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Central Finance
      </Link>
      <div className="glass-panel order-3 flex w-full gap-1 overflow-x-auto !rounded-full p-1.5 lg:order-none lg:w-auto">
        {LINKS.map((l) => {
          const active =
            l.href === "/"
              ? pathname === "/"
              : l.match.some((m) => pathname.startsWith(m));
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap rounded-full px-3.5 py-2.5 text-sm transition-colors sm:px-5 ${
                active
                  ? "bg-white/15 font-semibold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)]"
                  : "text-muted hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
      </div>
      {dbStatus === "ok" ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openAssistant}
            className="glass-button whitespace-nowrap !py-2 font-semibold !text-white"
          >
            <span aria-hidden>✦</span> <span className="xl:hidden">Question</span>
            <span className="hidden xl:inline">Poser une question</span>
          </button>
          <Link href="/foyer" className="hidden px-2 text-sm font-semibold xl:inline">
            {me.name}
          </Link>
          <button type="button" onClick={logout} className="glass-button whitespace-nowrap !py-2">
            Se déconnecter
          </button>
        </div>
      ) : null}
    </nav>
  );
}

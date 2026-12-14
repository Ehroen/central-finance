"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Accueil" },
  { href: "/comptes", label: "Comptes" },
  { href: "/saisir", label: "Saisir" },
  { href: "/pistes", label: "Pistes" },
  { href: "/foyer", label: "Foyer" },
];

export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="flex flex-wrap items-center justify-between gap-4">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Central Finance
      </Link>
      <div className="glass-panel order-3 flex w-full gap-1 overflow-x-auto !rounded-full p-1.5 sm:order-none sm:w-auto">
        {LINKS.map((l) => {
          const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap rounded-full px-3.5 py-2.5 sm:px-5 text-sm transition-colors ${
                active ? "bg-white/15 font-semibold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)]" : "text-muted hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
      </div>
      <div
        aria-label="Matthieu, admin du foyer"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 font-semibold"
      >
        M
      </div>
    </nav>
  );
}

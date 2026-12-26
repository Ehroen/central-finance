"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/comptes", label: "Comptes" },
  { href: "/immobilier", label: "Immobilier" },
  { href: "/saisir", label: "Saisir les soldes" },
];

/** Les trois vues du patrimoine, réunies sous un seul onglet. */
export function PatrimoineNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Patrimoine" className="glass-segment self-start">
      {TABS.map((t) => {
        const active = pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm transition-colors ${active ? "bg-white/15 font-semibold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)]" : "text-muted hover:text-white"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

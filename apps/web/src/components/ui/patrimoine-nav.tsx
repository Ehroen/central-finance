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
    <nav aria-label="Patrimoine" className="cf-segment self-start">
      {TABS.map((t) => {
        const active = pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className="whitespace-nowrap"
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

"use client";

import { useStore } from "@/lib/store";

/** Attend que les données de la base soient arrivées avant d'afficher la page (les formulaires partent des bonnes valeurs). */
export function DataGate({ children }: { children: React.ReactNode }) {
  const { dbStatus } = useStore();
  if (dbStatus === "chargement") {
    return (
      <p role="status" className="on-aurora py-24 text-center text-[15px] text-white/65">
        Chargement des comptes…
      </p>
    );
  }
  return <>{children}</>;
}

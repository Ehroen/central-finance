"use client";

import { useStore } from "@/lib/store";

/** Attend que les données de la base soient arrivées avant d'afficher la page (les formulaires partent des bonnes valeurs). */
export function DataGate({ children }: { children: React.ReactNode }) {
  const { dbStatus } = useStore();
  if (dbStatus === "chargement") {
    return (
      <p role="status" className="py-24 text-center text-[15px] text-muted">
        Chargement des comptes…
      </p>
    );
  }
  return <>{children}</>;
}

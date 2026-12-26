"use client";

import { useStore } from "@/lib/store";

/** Attend que les données soient arrivées avant d'afficher la page (les formulaires partent des bonnes valeurs). */
export function DataGate({ children }: { children: React.ReactNode }) {
  const { dbStatus, dbError, reload } = useStore();
  if (dbStatus === "chargement") {
    return (
      <p role="status" className="on-aurora py-24 text-center text-[15px] text-white/65">
        Chargement des comptes…
      </p>
    );
  }
  if (dbStatus === "erreur") {
    return (
      <main role="alert" className="glass-panel mx-auto mt-12 flex max-w-xl flex-col items-start gap-4 p-7">
        <h1 className="text-xl font-semibold">Les données ne sont pas disponibles</h1>
        <p className="text-muted">{dbError}</p>
        <button type="button" className="glass-pill px-6 py-3 font-semibold" onClick={reload}>
          Réessayer
        </button>
      </main>
    );
  }
  return <>{children}</>;
}

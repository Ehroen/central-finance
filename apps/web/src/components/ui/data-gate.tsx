"use client";

import { useStore } from "@/lib/store";

/** Attend que les données soient arrivées avant d'afficher la page (les formulaires partent des bonnes valeurs). */
export function DataGate({ children }: { children: React.ReactNode }) {
  const { dbStatus, dbError, reload } = useStore();
  if (dbStatus === "chargement") {
    return (
      <p role="status" className="py-24 text-center text-[15px] text-muted">
        Chargement des comptes…
      </p>
    );
  }
  if (dbStatus === "erreur") {
    return (
      <main role="alert" className="cf-card mx-auto mt-12 flex max-w-xl flex-col items-start gap-4 p-7">
        <h1 className="font-serif text-[21px]">Les données ne sont pas disponibles</h1>
        <p className="text-muted">{dbError}</p>
        <button type="button" className="cf-primary px-6 py-3 font-semibold" onClick={reload}>
          Réessayer
        </button>
      </main>
    );
  }
  return <>{children}</>;
}

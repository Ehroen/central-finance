"use client";

import { useState } from "react";
import { PasswordForm } from "@/components/connexion/password-form";
import { useStore } from "@/lib/store";

/** Mon compte : e-mail de connexion et mot de passe. */
export function MyAccount() {
  const { me, logins, logout } = useStore();
  const [state, setState] = useState<"fermé" | "ouvert" | "changé">("fermé");
  const email = logins.find((l) => l.memberId === me.id)?.email;
  return (
    <section aria-labelledby="mon-compte" className="glass-panel flex flex-col gap-4 p-7">
      <div className="flex flex-col gap-1">
        <h2 id="mon-compte" className="text-[17px] font-semibold">
          Mon compte
        </h2>
        <p className="break-words text-sm text-muted">Tu te connectes avec {email}.</p>
      </div>
      {state === "ouvert" ? (
        <div className="max-w-md">
          <PasswordForm action="Changer le mot de passe" onDone={() => setState("changé")} />
        </div>
      ) : null}
      {state === "changé" ? (
        <p role="status" className="text-sm text-gain">
          Mot de passe changé. Tes autres appareils sont déconnectés.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="glass-button" aria-expanded={state === "ouvert"} onClick={() => setState(state === "ouvert" ? "fermé" : "ouvert")}>
          {state === "ouvert" ? "Annuler" : "Changer mon mot de passe"}
        </button>
        <button type="button" className="glass-button" onClick={logout}>
          Se déconnecter
        </button>
      </div>
    </section>
  );
}

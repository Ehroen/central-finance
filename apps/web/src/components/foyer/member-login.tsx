"use client";

import { useState } from "react";
import type { Member } from "@cf/domain/types";
import { FormError, SubmitButton, useSubmit } from "@/components/connexion/form";
import { TextField } from "@/components/ui/text-field";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";

/** Pour l'admin : créer le compte de connexion d'un membre, ou lui donner un nouveau mot de passe. */
export function MemberLogin({ member }: { member: Member }) {
  const { logins, reload } = useStore();
  const login = logins.find((l) => l.memberId === member.id);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [given, setGiven] = useState<{ email: string; password: string } | null>(null);
  const { pending, error, submit } = useSubmit(async () => {
    setGiven(await api("identite/invitations", { memberId: member.id, email }));
    setOpen(false);
    await reload();
  });

  return (
    <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 break-words text-[13px] text-muted">
          {login ? `Se connecte avec ${login.email}${login.mustChangePassword ? " (n'a pas encore choisi son mot de passe)" : ""}` : "Pas de compte de connexion : c'est toi qui saisis ses comptes."}
        </p>
        <button
          type="button"
          className="glass-button !py-1.5 text-[13px]"
          aria-expanded={open}
          onClick={() => {
            setEmail(login?.email ?? "");
            setGiven(null);
            setOpen((x) => !x);
          }}
        >
          {open ? "Annuler" : login ? "Nouveau mot de passe" : `Inviter ${member.name}`}
        </button>
      </div>
      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <TextField label={`E-mail de ${member.name}`} type="email" autoComplete="off" required value={email} onChange={setEmail} />
          <FormError message={error} />
          <SubmitButton pending={pending}>{login ? "Donner un nouveau mot de passe" : "Créer son compte"}</SubmitButton>
        </form>
      ) : null}
      {given ? (
        <div role="status" className="glass-tile flex flex-col gap-1.5 p-4">
          <span className="text-[13px] text-muted">Mot de passe provisoire de {member.name}</span>
          <span className="select-all font-mono text-lg font-semibold tracking-wide">{given.password}</span>
          <span className="text-[13px] text-muted">Dis-le-lui de vive voix, avec son e-mail ({given.email}). Il ne sera plus affiché, et devra être changé à la première connexion.</span>
        </div>
      ) : null}
    </div>
  );
}

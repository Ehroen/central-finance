"use client";

import { useState } from "react";
import { TextField } from "@/components/ui/text-field";
import { api } from "@/lib/api";
import { FormError, SubmitButton, useSubmit } from "./form";

/** Changer son mot de passe. `current` : le mot de passe actuel s'il vient d'être saisi, pour ne pas le redemander. */
export function PasswordForm({ current: known, action, onDone }: { current?: string; action: string; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const { pending, error, submit } = useSubmit(async () => {
    if (next !== again) throw new Error("Les deux nouveaux mots de passe ne sont pas identiques.");
    await api("identite/password", { current: known || current, next });
    onDone();
  });
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {known ? null : <TextField label="Mot de passe actuel" type="password" autoComplete="current-password" required value={current} onChange={setCurrent} />}
      <TextField label="Nouveau mot de passe" hint="Au moins 10 caractères. Une petite phrase est facile à retenir." type="password" autoComplete="new-password" required minLength={10} value={next} onChange={setNext} />
      <TextField label="Nouveau mot de passe, encore une fois" type="password" autoComplete="new-password" required value={again} onChange={setAgain} />
      <FormError message={error} />
      <SubmitButton pending={pending}>{action}</SubmitButton>
    </form>
  );
}

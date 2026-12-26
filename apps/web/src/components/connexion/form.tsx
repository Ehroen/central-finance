"use client";

import { useState } from "react";

/** Envoi d'un formulaire : bouton en attente, message d'erreur, pas de double envoi. */
export function useSubmit(send: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await send();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    }
    setPending(false);
  };
  return { pending, error, submit };
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm text-loss">
      {message}
    </p>
  ) : null;
}

export function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="cf-primary self-start px-7 py-3 font-semibold disabled:opacity-50">
      {pending ? "Un instant…" : children}
    </button>
  );
}

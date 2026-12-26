"use client";

// Page /connexion. Selon la situation, elle affiche une étape :
// créer le compte administrateur (premier lancement), se connecter, remplacer un mot
// de passe provisoire, ou choisir entre un foyer vide et la démonstration.

import { useCallback, useEffect, useState } from "react";
import { normalizeData, type Action } from "@cf/domain/actions";
import type { Data } from "@cf/domain/types";
import { TextField } from "@/components/ui/text-field";
import { ApiError, api, goTo, postAction, type MyLogin } from "@/lib/api";
import { FormError, SubmitButton, useSubmit } from "./form";
import { PasswordForm } from "./password-form";

type Step =
  | { name: "chargement" }
  | { name: "erreur"; message: string }
  | { name: "installation"; adminName: string | null }
  | { name: "connexion" }
  | { name: "mot-de-passe" }
  | { name: "choix"; memberId: string };

/** Où en est-on ? Si tout est prêt, on entre dans l'application. */
async function currentStep(): Promise<Step> {
  try {
    const setup = await api<{ needed: boolean; adminName: string | null }>("identite/setup");
    if (setup.needed) return { name: "installation", adminName: setup.adminName };
    const login = await api<MyLogin>("identite/me");
    if (login.mustChangePassword) return { name: "mot-de-passe" };
    if (login.household === "a-choisir") return { name: "choix", memberId: login.memberId };
    return goTo("/");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return { name: "connexion" };
    return { name: "erreur", message: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export function Connexion() {
  const [step, setStep] = useState<Step>({ name: "chargement" });
  // Le mot de passe provisoire qui vient d'être tapé, pour ne pas le redemander à l'étape suivante.
  const [typed, setTyped] = useState("");
  const next = useCallback(async () => setStep(await currentStep()), []);

  useEffect(() => {
    void currentStep().then(setStep);
  }, []);

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-6 px-5 py-10">
      <p className="on-aurora text-center text-lg font-semibold tracking-tight">Central Finance</p>
      <div className="glass-panel flex flex-col gap-5 p-6 sm:p-8">
        {step.name === "chargement" ? <p role="status">Un instant…</p> : null}
        {step.name === "erreur" ? (
          <>
            <Title text="L'application ne répond pas">{step.message}</Title>
            <button type="button" className="glass-pill self-start px-7 py-3 font-semibold" onClick={next}>
              Réessayer
            </button>
          </>
        ) : null}
        {step.name === "installation" ? <Installation adminName={step.adminName} onDone={next} /> : null}
        {step.name === "connexion" ? (
          <LoginForm
            onDone={(password) => {
              setTyped(password);
              return next();
            }}
          />
        ) : null}
        {step.name === "mot-de-passe" ? (
          <>
            <Title text="Choisis ton mot de passe">Celui qu&apos;on t&apos;a donné ne sert qu&apos;une fois. Choisis le tien, personne d&apos;autre ne le connaîtra.</Title>
            <PasswordForm current={typed} action="Enregistrer et entrer" onDone={next} />
          </>
        ) : null}
        {step.name === "choix" ? <HouseholdChoice memberId={step.memberId} onDone={next} /> : null}
      </div>
    </main>
  );
}

function Title({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-bold tracking-tight">{text}</h1>
      <p className="text-[15px] text-muted">{children}</p>
    </div>
  );
}

function LoginForm({ onDone }: { onDone: (password: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { pending, error, submit } = useSubmit(async () => {
    await api("identite/login", { email, password });
    await onDone(password);
  });
  return (
    <>
      <Title text="Connexion">Entre ton e-mail et ton mot de passe.</Title>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="E-mail" type="email" autoComplete="username" required value={email} onChange={setEmail} />
        <TextField label="Mot de passe" type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
        <FormError message={error} />
        <SubmitButton pending={pending}>Se connecter</SubmitButton>
      </form>
      <p className="text-[13px] text-white/65">Mot de passe oublié, ou pas encore de compte ? Demande à l&apos;administrateur du foyer : il peut t&apos;en donner un nouveau depuis la page Foyer.</p>
    </>
  );
}

function Installation({ adminName, onDone }: { adminName: string | null; onDone: () => Promise<void> }) {
  const [name, setName] = useState(adminName ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const { pending, error, submit } = useSubmit(async () => {
    if (password !== again) throw new Error("Les deux mots de passe ne sont pas identiques.");
    await api("identite/setup", { name, email, password });
    await onDone();
  });
  return (
    <>
      <Title text="Créer le compte administrateur">
        {adminName ? "Tes données sont toujours là. Il ne manque que ton e-mail et un mot de passe pour les protéger." : "Bienvenue ! Ce compte voit tout le foyer et invite les autres membres."}
      </Title>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="Prénom" autoComplete="given-name" required maxLength={80} value={name} onChange={setName} />
        <TextField label="E-mail" type="email" autoComplete="username" required value={email} onChange={setEmail} />
        <TextField label="Mot de passe" hint="Au moins 10 caractères. Une petite phrase est facile à retenir." type="password" autoComplete="new-password" required minLength={10} value={password} onChange={setPassword} />
        <TextField label="Mot de passe, encore une fois" type="password" autoComplete="new-password" required value={again} onChange={setAgain} />
        <FormError message={error} />
        <SubmitButton pending={pending}>Créer mon compte</SubmitButton>
      </form>
    </>
  );
}

/** Sauvegarde des toutes premières versions, quand tout était gardé dans le navigateur. */
const LEGACY_DATA_KEY = "central-finance:data:v1";
const LEGACY_BACKUP_KEY = "central-finance:data:v1:importee";

function HouseholdChoice({ memberId, onDone }: { memberId: string; onDone: () => Promise<void> }) {
  const [legacy] = useState(() => localStorage.getItem(LEGACY_DATA_KEY));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (make: () => Action) => {
    setPending(true);
    setError(null);
    try {
      const action = make();
      await postAction(action);
      if (action.type === "importData" && legacy) {
        localStorage.setItem(LEGACY_BACKUP_KEY, legacy);
        localStorage.removeItem(LEGACY_DATA_KEY);
      }
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    }
    setPending(false);
  };
  const option = (title: string, detail: string, make: () => Action) => (
    <button type="button" disabled={pending} onClick={() => choose(make)} className="glass-tile flex cursor-pointer flex-col gap-1 border border-white/15 p-4 text-left transition-colors hover:border-[#c084fc] disabled:opacity-50">
      <span className="font-semibold">{title}</span>
      <span className="text-[13px] text-muted">{detail}</span>
    </button>
  );
  return (
    <>
      <Title text="Par quoi commencer ?">Tu pourras changer d&apos;avis plus tard depuis la page Foyer.</Title>
      <div className="flex flex-col gap-3">
        {legacy ? option("Reprendre les données de ce navigateur", "Des comptes saisis avec une ancienne version ont été trouvés ici.", () => ({ type: "importData", data: normalizeData(JSON.parse(legacy) as Partial<Data>) })) : null}
        {option("Commencer avec un foyer vide", "Pour saisir vos vrais comptes, à partir de zéro.", () => ({ type: "startEmpty", memberId }))}
        {option("Charger les données de démonstration", "Une famille inventée, pour découvrir l'application.", () => ({ type: "resetDemo" }))}
        <FormError message={error} />
      </div>
    </>
  );
}

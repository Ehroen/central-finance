import Link from "next/link";

export function ComingSoon({ title, phase, children }: { title: string; phase: string; children: React.ReactNode }) {
  return (
    <main className="glass-panel mx-auto flex w-full max-w-xl flex-col items-center gap-4 p-10 text-center">
      <span className="text-sm text-muted">Arrive en {phase}</span>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="leading-relaxed text-muted">{children}</p>
      <Link href="/" className="glass-pill mt-2 px-6 py-3 font-semibold">
        Retour à l&apos;accueil
      </Link>
    </main>
  );
}

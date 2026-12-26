export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-4 pt-2 md:flex-row md:items-end md:justify-between">
      <div className="on-aurora flex flex-col gap-1.5">
        <h1 className="text-4xl font-bold tracking-[-0.03em] sm:text-5xl">{title}</h1>
        {subtitle ? <p className="text-muted">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-3">{children}</div> : null}
    </header>
  );
}

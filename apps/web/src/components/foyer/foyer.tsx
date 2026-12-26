"use client";

import Link from "next/link";
import { useState } from "react";
import { formatEuro } from "@cf/domain/format";
import { memberLines } from "@cf/domain/portfolio";
import { useStore } from "@/lib/store";
import type { Member } from "@cf/domain/types";
import { MoneyInput } from "@/components/ui/money-input";
import { PageHeader } from "@/components/ui/page-header";
import { MemberLogin } from "./member-login";
import { AdviceSettings } from "./advice-settings";
import { MyAccount } from "./my-account";

export function Foyer() {
  const { data, me, isAdmin, addMember, restart } = useStore();
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<"demo" | "vide" | null>(null);
  const visible = isAdmin ? data.members : data.members.filter((m) => m.id === me.id);
  const nets = Object.fromEntries(memberLines(data).map((l) => [l.id, l.net]));

  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "central-finance-sauvegarde.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        title={isAdmin ? "Foyer" : "Mon profil"}
        subtitle="Le revenu mensuel et ces réglages servent au budget et aux pistes d'épargne."
      />

      <div className="grid gap-5 md:grid-cols-2">
        {visible.map((m) => (
          <MemberCard key={m.id} member={m} net={nets[m.id] ?? 0} />
        ))}
      </div>

      <MyAccount />

      {isAdmin ? <AdviceSettings /> : null}

      {isAdmin ? (
        <section aria-labelledby="admin" className="cf-card flex flex-col gap-5 p-7">
          <h2 id="admin" className="font-serif text-[21px]">
            Administration
          </h2>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              addMember(name.trim());
              setName("");
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">Nouveau membre</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom" className="cf-input sm:w-64" />
            </label>
            <button type="submit" className="cf-primary px-6 py-3 font-semibold">
              Ajouter
            </button>
          </form>
          <div className="flex flex-col items-start gap-2">
            <p className="text-[13px] text-muted">Ce que la famille a demandé à l&apos;assistant, et ses réponses.</p>
            <Link href="/foyer/questions" className="cf-button">
              Questions posées
            </Link>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted">
              Les données sont enregistrées sur l&apos;ordinateur qui fait tourner l&apos;application. Pense à exporter une sauvegarde de temps en temps.
            </p>
            {confirm ? (
              <p role="alert" className="text-sm text-loss">
                Tout ce qui a été saisi sera effacé, et les autres membres devront être invités à nouveau. Toi, tu gardes ton compte.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="cf-button" onClick={exportData}>
                Exporter une sauvegarde
              </button>
              {confirm ? (
                <>
                  <button type="button" className="cf-button !text-loss" onClick={() => restart(confirm)}>
                    {confirm === "demo" ? "Confirmer : tout remettre aux données de démonstration" : "Confirmer : tout effacer"}
                  </button>
                  <button type="button" className="cf-button" onClick={() => setConfirm(null)}>
                    Annuler
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="cf-button" data-tone="danger" onClick={() => setConfirm("demo")}>
                    Charger les données de démonstration
                  </button>
                  <button type="button" className="cf-button" data-tone="danger" onClick={() => setConfirm("vide")}>
                    Tout effacer et repartir d&apos;un foyer vide
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}

function MemberCard({ member, net }: { member: Member; net: number }) {
  const { updateMember, me, isAdmin } = useStore();
  return (
    <section aria-labelledby={`m-${member.id}`} className="cf-card flex flex-col gap-4 p-7">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`m-${member.id}`} className="text-xl font-semibold">
          {member.name}
          {member.role === "admin" ? <span className="ml-2 text-[13px] font-normal text-muted">admin</span> : null}
        </h2>
        <span className="font-semibold">{formatEuro(net)}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput label="Revenu net mensuel" value={member.monthlyIncome || ""} placeholder="0" onChange={(v) => updateMember(member.id, { monthlyIncome: v === "" ? 0 : Number(v) })} />
        <MoneyInput label="Seuil du compte courant" value={member.idleThreshold} onChange={(v) => updateMember(member.id, { idleThreshold: v === "" ? 0 : Number(v) })} />
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[13px] text-muted">Épargne de précaution</span>
          <select value={member.emergencyMonths} onChange={(e) => updateMember(member.id, { emergencyMonths: Number(e.target.value) })} className="cf-input">
            {[3, 4, 6, 9, 12].map((n) => (
              <option key={n} value={n}>
                {n} mois de dépenses
              </option>
            ))}
          </select>
        </label>
      </div>
      {isAdmin && member.id !== me.id ? <MemberLogin member={member} /> : null}
    </section>
  );
}

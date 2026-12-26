"use client";

import { useStore } from "@/lib/store";
import type { Owner } from "@cf/domain/types";

/** Choix des propriétaires d'un compte. Les parts sont réparties à égalité. */
export function OwnersEditor({ value, onChange }: { value: Owner[]; onChange: (owners: Owner[]) => void }) {
  const { data, me, isAdmin } = useStore();
  const selected = new Set(value.map((o) => o.memberId));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    if (!isAdmin) next.add(me.id);
    if (next.size === 0) return;
    const share = 1 / next.size;
    onChange([...next].map((memberId) => ({ memberId, share })));
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] text-muted">Propriétaires (parts égales)</legend>
      <div className="flex flex-wrap gap-2">
        {data.members.map((m) => {
          const locked = !isAdmin && m.id === me.id;
          return (
            <button key={m.id} type="button" aria-pressed={selected.has(m.id)} disabled={locked} onClick={() => toggle(m.id)} className="glass-button disabled:cursor-default">
              {m.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

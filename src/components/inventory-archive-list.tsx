"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Archive } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { inventorySheetTitle } from "@/lib/fixed-asset-office-print";

type ArchivedInventory = { id: string; year: number; site: string; itemCount: number };
type ArchiveState = { status: "loading" } | { status: "error" } | { status: "ready"; items: ArchivedInventory[] };

export function InventoryArchiveList() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ArchiveState>({ status: "loading" });
  useEffect(() => {
    if (!open) return;
    let active = true;
    void apiRequest<ArchivedInventory[]>("/fixed-assets/inventory-archives").then(
      items => { if (active) setState({ status: "ready", items }); },
      () => { if (active) setState({ status: "error" }); },
    );
    return () => { active = false; };
  }, [open]);

  return <section aria-label="Archives du patrimoine" className="rounded-2xl border border-slate-200 bg-white p-4">
    <button type="button" aria-expanded={open} aria-controls="inventory-archive-list" onClick={() => { if (!open) setState({ status: "loading" }); setOpen(!open); }} className="flex w-full items-center gap-3 text-left text-sm font-semibold text-slate-900"><Archive className="h-5 w-5 text-blue-700" aria-hidden="true" /> Inventaires du patrimoine clôturés <span className="ml-auto text-slate-500">{open ? "Masquer" : "Afficher"}</span></button>
    {open && <div id="inventory-archive-list" className="mt-3 border-t border-slate-100 pt-3 text-sm">
      {state.status === "loading" ? <p role="status">Chargement des inventaires…</p> :
        state.status === "error" ? <p role="alert">Impossible de charger les inventaires clôturés.</p> :
        state.items.length === 0 ? <p>Aucun inventaire du patrimoine n’a encore été clôturé.</p> :
        <ul className="divide-y divide-slate-100">{state.items.map(item => <li key={item.id}>
          <Link prefetch={false} href={"/patrimoine?inventaire=" + encodeURIComponent(item.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 text-blue-800 hover:bg-blue-50">
            <span><strong>{inventorySheetTitle(item.year)}</strong><small className="block text-slate-600">{item.site} · {item.itemCount} bien(s)</small></span><span>Consulter</span>
          </Link>
        </li>)}</ul>}
    </div>}
  </section>;
}

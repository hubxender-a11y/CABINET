"use client";
import { useRef, useState } from "react";
import { apiRequest, ApiRequestError } from "@/lib/api";
import { getSessionToken } from "@/lib/session";
import { listAssetCategoryChoices } from "@/lib/fixed-asset-categories";
import { parseAssetImport, assetImportProblem, importKey, type ImportAssetRow } from "@/lib/fixed-asset-import";

type Registered = { assetNumber: string; name: string; location: string | null };
const choices = listAssetCategoryChoices();
const offices = (s: string) => {
  const k = importKey(s);
  return k === "BUREAUINFORMATIQUEIT" || k === "BUREAUINFORMATIQUE" ? "BUREAUIT" : k;
};
const nameOffice = (name: string, office: string) => importKey(name)+":"+offices(office);
const suggestion = (r: ImportAssetRow) => {
  const n = importKey(r.name);
  const label = /^(LAPTOP|ORDINATEURPORTABLE)/.test(n) ? "Ordinateurs portables" :
    /^(MONITEUR|ECRAN)/.test(n) ? "Écrans et périphériques" :
    /^(UNITECENTRALE|ORDINATEURFIXE)/.test(n) ? "Ordinateurs fixes" :
    /^(ONDULAIRE|ONDULEUR)/.test(n) ? "Onduleurs" : "";
  if (!label || !/^CTRS\/\d{4}2442/i.test(r.code)) return "";
  return choices.find(c=> c.value.startsWith("2442") && importKey(c.label).includes(importKey(label)))?.value ?? "";
};
const control = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
export default function AssetCsvImport({ onSaved }: { onSaved: () => Promise<void> }) {
  const [rows,setRows] = useState<ImportAssetRow[]>([]);
  const [accounts,setAccounts] = useState<Record<number,string>>({});
  const [existing,setExisting] = useState<Registered[]>([]);
  const [office,setOffice] = useState("");
  const [view,setView] = useState<"cabinet"|"bailleur">("cabinet");
  const [checked,setChecked] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [errors,setErrors] = useState<Record<number,string>>({});
  const [states,setStates] = useState<Record<number,string>>({});
  const session = useRef<string | null>(null);
  const alive = useRef(0);
  const exact = new Set(existing.map(x=>importKey(x.assetNumber)));
  const similar = new Set(existing.map(x=>nameOffice(x.name,x.location ?? "")));
  const counts = new Map<string,number>();
  for (const r of rows) if(r.code) counts.set(importKey(r.code),(counts.get(importKey(r.code))??0)+1);
  function reason(r: ImportAssetRow,i: number) {
    if (states[i]) return states[i];
    if (r.landlord) return "Hors registre";
    if (r.code && exact.has(importKey(r.code))) return "Déjà au registre";
    if (r.code && (counts.get(importKey(r.code))??0)>1) return "Doublon dans le fichier";
    if (similar.has(nameOffice(r.name,r.office))) return "Même désignation dans ce bureau, à rapprocher";
    return assetImportProblem(r,accounts[i] ?? "");
  }
  const eligible = rows.map((r,i)=>[r,i] as const).filter(([r,i])=>!reason(r,i));
  const visible = rows.map((r,i)=>[r,i] as const).filter(([r])=>r.landlord===(view==="bailleur") && (!office || r.office===office));
  async function load(file: File) {
    const seq = ++alive.current;
    setBusy(true); setMessage(""); setRows([]); setExisting([]); setErrors({}); setStates({}); setChecked(false); setOffice("");
    try {
      if (file.size>1000000) throw new Error("Fichier trop volumineux (1 Mo maximum).");
      const parsed = parseAssetImport(await file.text());
      const token = getSessionToken();
      if (!token) throw new Error("Reconnectez-vous avant de charger une liste.");
      const registry = await apiRequest<Registered[]>("/fixed-assets");
      if (seq!==alive.current || getSessionToken()!==token) throw new Error("La session a changé. Rechargez le CSV.");
      session.current=token;
      setExisting(registry);
      setAccounts(Object.fromEntries(parsed.map((r,i)=>[i,suggestion(r)])));
      setView(parsed.every(r=>r.landlord)?"bailleur":"cabinet"); setRows(parsed);
    } catch(e) { setMessage(e instanceof Error?e.message:"Impossible de lire le fichier."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!checked || busy || !eligible.length || !session.current) return;
    const expected=session.current;
    if (getSessionToken()!==expected) { setMessage("La session a changé. Rechargez le CSV."); return; }
    setBusy(true); setMessage(""); setErrors({});
    let added=0, skipped=0;
    const outcomes: Record<number,string> = {}, failures: Record<number,string> = {};
    try {
      const latest=await apiRequest<Registered[]>("/fixed-assets");
      const codes=new Set(latest.map(x=>importKey(x.assetNumber)));
      const locations=new Set(latest.map(x=>nameOffice(x.name,x.location??"")));
      for (const [r,i] of eligible) {
        if (expected!==getSessionToken()) throw new Error("La session a changé ; l’import a été arrêté.");
        if (codes.has(importKey(r.code)) || locations.has(nameOffice(r.name,r.office))) { outcomes[i]="Déjà au registre"; skipped++; continue; }
        try {
          await apiRequest("/fixed-assets", {method:"POST",body:JSON.stringify({
            assetNumber:r.code, name:r.name, category:accounts[i], acquiredAt:r.date,
            inServiceAt:r.date, acquisitionCost:r.amount, residualValue:"0",
            currency:r.currency, usefulLifeMonths:60, quantity:r.qty, location:r.office,
            notes:[r.state ? "État relevé : "+r.state+"." : "", r.note, "Mise en service conventionnelle : "+r.date+"."].filter(Boolean).join(" ").slice(0,1000)
          })});
          outcomes[i]="Ajouté au registre"; added++;
          codes.add(importKey(r.code)); locations.add(nameOffice(r.name,r.office));
        } catch(e) {
          failures[i]=e instanceof Error?e.message:"Enregistrement refusé.";
          if (e instanceof ApiRequestError && [401,403,429,500,502,503,504].includes(e.status)) throw e;
        }
        setStates(old=>({...old,...outcomes}));
      }
      setMessage(added+" ajouté(s), "+skipped+" déjà présents, "+Object.keys(failures).length+" non enregistrés.");
    } catch(e) { setMessage(added+" ajouté(s). Import arrêté : "+(e instanceof Error?e.message:"erreur du serveur.")); }
    finally {
      setStates(old=>({...old,...outcomes})); setErrors(failures); setChecked(false);
      if (added && expected===getSessionToken()) await onSaved();
      setBusy(false);
    }
  }
  return <details className="mx-4 mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
    <summary className="cursor-pointer font-semibold text-slate-900">Importer le matériel par bureau</summary>
    <div className="mt-3 space-y-3 text-sm text-slate-700">
      <p>Entreprise : <strong>Cabinet Transparency</strong>. Charger un CSV ne modifie pas le registre. Les biens liés au bailleur sont consultables séparément et ne sont jamais enregistrés ici comme des immobilisations.</p>
      <label className="block font-medium">Fichier de préparation (.csv)<input className="mt-1 block max-w-full" type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>{ const file=e.target.files?.[0]; if(file) void load(file); }}/></label>
      {rows.length>0 && <>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={control} aria-pressed={view==="cabinet"} onClick={()=>{setView("cabinet");setOffice("");}}>Cabinet ({rows.filter(r=>!r.landlord).length})</button>
          <button type="button" className={control} aria-pressed={view==="bailleur"} onClick={()=>{setView("bailleur");setOffice("");}}>Bailleur : aperçu ({rows.filter(r=>r.landlord).length})</button>
          <select aria-label="Filtrer l’aperçu par bureau" className={control} value={office} onChange={e=>setOffice(e.target.value)}><option value="">Tous les bureaux</option>{[...new Set(rows.filter(r=>r.landlord===(view==="bailleur")).map(r=>r.office))].sort().map(o=><option key={o}>{o}</option>)}</select>
        </div>
        <div className="max-h-[26rem] overflow-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[650px] text-left"><thead className="sticky top-0 bg-slate-100"><tr>{["Bureau","Bien","Quantité","Compte ou observations","Contrôle"].map(s=><th key={s} className="p-2">{s}</th>)}</tr></thead>
          <tbody>{visible.map(([r,i])=><tr key={i} className="border-t border-slate-100"><td className="p-2">{r.office}</td><td className="p-2">{r.name}<span className="block text-xs">{r.code || "Sans code"}</span><span className="block text-xs text-slate-600">{r.date} · {r.amount} {r.currency || "(devise à préciser)"}</span></td><td className="p-2">{r.qty}</td><td className="p-2">{r.landlord?r.note:
            <select className={control+" max-w-56"} aria-label={"Compte de "+r.name} disabled={busy||!!states[i]} value={accounts[i]??""} onChange={e=>{setAccounts(old=>({...old,[i]:e.target.value}));setChecked(false);}}><option value="">Choisir le compte</option>{choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select>}</td><td className="p-2">{errors[i]||reason(r,i)||"Prêt à ajouter"}</td></tr>)}</tbody></table>
        </div>
        {view==="cabinet" && <div className="space-y-2"><p>{eligible.length} ligne(s) prêtes à ajouter, tous bureaux confondus. Dates d’acquisition et de mise en service reprises du CSV ; durée d’usage par défaut de l’application : 60 mois.</p>
          <label className="block"><input type="checkbox" checked={checked} disabled={busy || !eligible.length} onChange={e=>setChecked(e.target.checked)}/> J’ai vérifié les lignes prêtes et je confirme leur ajout dans Cabinet Transparency.</label>
          <button type="button" disabled={!checked||!eligible.length||busy} onClick={()=>void save()} className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50">Ajouter les {eligible.length} lignes prêtes</button>
        </div>}
      </>}
      {busy&&<p role="status">Traitement en cours…</p>}
      {message&&<p role="status">{message}</p>}
    </div>
  </details>;
}

"use client";
import { useEffect, useState } from "react";
import { apiRequest, apiRequestBlob } from "@/lib/api";

export type AssetIntakeRow={code:string; name:string; office:string; owner:"CABINET"|"BAILLEUR"};
const archiveFile="CTRS_Patrimoine_Saisie_Simple_2026.xlsx";
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]/g,"").toUpperCase();
const officeKey=(s:string)=>["BUREAUINFORMATIQUE","BUREAUINFORMATIQUEIT"].includes(normalize(s))?"BUREAUIT":normalize(s);
async function worksheet(blob:Blob) {
  if(blob.size>300000) throw new Error("Le relevé dépasse la taille attendue.");
  const b=await blob.arrayBuffer(), v=new DataView(b);
  let end=b.byteLength-22;
  while(end>=0 && v.getUint32(end,true)!==0x06054b50) end--;
  if(end<0) throw new Error("Classeur invalide.");
  const total=v.getUint16(end+10,true);
  let p=v.getUint32(end+16,true);
  for(let i=0;i<Math.min(total,30);i++){
    if(p+46>b.byteLength || v.getUint32(p,true)!==0x02014b50) break;
    const sl=v.getUint32(p+20,true), ul=v.getUint32(p+24,true), len=v.getUint16(p+28,true);
    const q=v.getUint32(p+42,true), kind=v.getUint16(p+10,true);
    const n=new TextDecoder().decode(b.slice(p+46,p+46+len));
    if(n==="xl/worksheets/sheet1.xml") {
      if(ul>180000 || sl>180000 || q+30>b.byteLength || v.getUint32(q,true)!==0x04034b50) break;
      const off=q+30+v.getUint16(q+26,true)+v.getUint16(q+28,true);
      if(off+sl>b.byteLength) break;
      const d=b.slice(off,off+sl);
      if(kind===0 && sl===ul) return new TextDecoder().decode(d);
      if(kind===8){
        const reader=new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        let size=0, text=""; const dec=new TextDecoder();
        try {
          for(;;) {
            const r=await reader.read(); if(r.done) break;
            size+=r.value.length; if(size>ul || size>180000) throw new Error("Feuille trop grande.");
            text+=dec.decode(r.value,{stream:true});
          }
          if(size===ul) return text+dec.decode();
        } finally { await reader.cancel().catch(()=>{}); }
      }
      break;
    }
    p+=46+len+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  throw new Error("Feuille privée introuvable.");
}
function readRows(xml:string):AssetIntakeRow[] {
  if(/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Feuille non valide.");
  const tree=new DOMParser().parseFromString(xml,"application/xml");
  const all=Array.from(tree.getElementsByTagName("row"));
  if(all.length<2 || all.length>301) throw new Error("Relevé incomplet.");
  const seen=new Set<string>();
  return all.slice(1).flatMap(row=>{
    const [code,name,office,owner]=Array.from(row.getElementsByTagName("c")).map(c=>c.textContent?.trim()??"");
    if(!/^CTRS-(INV|BAIL)-2026-\d{3,4}$/.test(code??"") || !name || name.length>180 || !office || office.length>160 ||
      (owner!=="CABINET" && owner!=="BAILLEUR") || seen.has(code)) return [];
    seen.add(code);
    return [{code,name,office,owner}];
  });
}
export default function AssetIntake({assets,onComplete}:{assets:Array<{assetNumber:string;name:string;location:string|null}>;onComplete:(row:AssetIntakeRow)=>void}){
  const [rows,setRows]=useState<AssetIntakeRow[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const docs=await apiRequest<Array<{id:string;originalName:string}>>("/archives?category=INTERNAL&q="+encodeURIComponent(archiveFile));
        const doc=docs.find(d=>d.originalName===archiveFile);
        if(!doc)return;
        const content=await apiRequestBlob("/archives/"+encodeURIComponent(doc.id)+"/content");
        const data=readRows(await worksheet(content));
        if(active)setRows(data);
      }catch{if(active)setError("Le relevé des biens à compléter n’a pas pu être chargé.");}
    }
    void load();
    return ()=>{active=false;};
  },[]);
  if(!rows.length)return error?<p className="px-4 py-2 text-sm text-amber-800">{error}</p>:null;
  const serials=new Set(assets.map(x=>normalize(x.assetNumber)));
  const names=new Set(assets.map(x=>officeKey(x.location??"")+":"+normalize(x.name)));
  const pending=rows.filter(x=>x.owner==="CABINET"&&!serials.has(normalize(x.code))&&!names.has(officeKey(x.office)+":"+normalize(x.name)));
  const landlord=rows.filter(x=>x.owner==="BAILLEUR");
  const groups=(list:AssetIntakeRow[])=>[...new Set(list.map(x=>x.office))].sort().map(place=>({
    place,items:list.filter(x=>x.office===place)
  }));
  return <div className="grid gap-3 p-4">
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="font-semibold text-slate-900">Matériel à compléter ({pending.length})</h3>
      <p className="mb-3 text-sm text-slate-600">Nom, bureau et numéro d’inventaire. Pas de montant ni d’amortissement tant que la fiche n’est pas complétée.</p>
      {groups(pending).map(({place,items})=><details className="border-t border-slate-200 py-2" key={place}><summary className="cursor-pointer font-medium">{place} ({items.length})</summary>
        <ul className="divide-y divide-slate-200 pt-2">{items.map(x=><li key={x.code} className="flex flex-wrap items-center justify-between gap-2 py-2"><div>{x.name}<span className="block text-xs text-slate-500">{x.code}</span></div><button type="button" onClick={()=>onComplete(x)} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm">Compléter</button></li>)}</ul>
      </details>)}
    </section>
    <details className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer font-semibold">Suivi bailleur ({landlord.length})</summary><p className="my-2 text-sm text-slate-600">Bien séparé du patrimoine du cabinet.</p>
      {groups(landlord).map(({place,items})=><div key={place} className="border-t border-slate-200 py-2"><strong>{place}</strong><ul className="mt-1 space-y-1 text-sm">{items.map(x=><li key={x.code}>{x.name} <span className="text-slate-500">· {x.code}</span></li>)}</ul></div>)}
    </details>
  </div>;
}

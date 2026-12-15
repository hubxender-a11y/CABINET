"use client";
import { useEffect, useState } from "react";
import { apiRequest, apiRequestBlob } from "@/lib/api";

export type AssetIntakeRow={code:string; name:string; office:string; owner:"CABINET"|"BAILLEUR";sourceCode?:string};

const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]/g,"").toUpperCase();
const officeKey=(s:string)=>["BUREAUINFORMATIQUE","BUREAUINFORMATIQUEIT"].includes(normalize(s))?"BUREAUIT":normalize(s);
async function worksheet(blob:Blob, entryName="xl/worksheets/sheet1.xml") {
  if(blob.size>300000) throw new Error("Le relevé dépasse la taille attendue.");
  const b=await blob.arrayBuffer(), v=new DataView(b);
  let end=b.byteLength-22;
  while(end>=0 && v.getUint32(end,true)!==0x06054b50) end--;
  if(end<0) throw new Error("Classeur invalide.");
  const total=v.getUint16(end+10,true);
  let p=v.getUint32(end+16,true);
  for(let i=0;i<Math.min(total,300);i++){
    if(p+46>b.byteLength || v.getUint32(p,true)!==0x02014b50) break;
    const sl=v.getUint32(p+20,true), ul=v.getUint32(p+24,true), len=v.getUint16(p+28,true);
    const q=v.getUint32(p+42,true), kind=v.getUint16(p+10,true);
    const n=new TextDecoder().decode(b.slice(p+46,p+46+len));
    if(n===entryName) {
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
const originalFile="FICHE DES IMMO (4) (1) (1).xlsx";
const xmlDoc=(s:string)=>{
  if(/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error("Feuille non valide.");
  const result=new DOMParser().parseFromString(s,"application/xml");
  if(result.getElementsByTagName("parsererror").length) throw new Error("Feuille illisible.");
  return result;
};
async function readOriginal(blob:Blob):Promise<AssetIntakeRow[]> {
  const wb=xmlDoc(await worksheet(blob,"xl/workbook.xml"));
  const rel=xmlDoc(await worksheet(blob,"xl/_rels/workbook.xml.rels"));
  const refs=new Map(Array.from(rel.getElementsByTagNameNS("*","Relationship")).map(x=>[x.getAttribute("Id"),x.getAttribute("Target")]));
  let shared:string[]=[];
  try{
    const table=xmlDoc(await worksheet(blob,"xl/sharedStrings.xml"));
    shared=Array.from(table.getElementsByTagNameNS("*","si")).map(s=>Array.from(s.getElementsByTagNameNS("*","t")).map(t=>t.textContent??"").join(""));
  }catch{}
  const out:AssetIntakeRow[]=[];
  const sheets=Array.from(wb.getElementsByTagNameNS("*","sheet")).slice(0,25);
  for(const [idx,sheet] of sheets.entries()) {
    if(sheet.getAttribute("state")==="hidden"||sheet.getAttribute("state")==="veryHidden") continue;
    const ref=sheet.getAttribute("r:id")||sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const target=refs.get(ref)??"";
    const path=target.startsWith("/")?target.slice(1):"xl/"+target;
    if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) continue;
    let office=(sheet.getAttribute("name")??"").trim();
    if(!office||office.length>160) continue;
    const xml=xmlDoc(await worksheet(blob,path));
    let columns: {name:number;code:number;note:number}|null=null;
    for(const row of Array.from(xml.getElementsByTagNameNS("*","row")).slice(0,400)) {
      const c:string[]=[];
      for(const cell of Array.from(row.getElementsByTagNameNS("*","c"))) {
        const col=cell.getAttribute("r")?.match(/^([A-Z])\d+$/)?.[1];
        if(!col)continue;
        const value=cell.getElementsByTagNameNS("*","v")[0]?.textContent??"";
        c[col.charCodeAt(0)-65]=(cell.getAttribute("t")==="s"?shared[Number(value)]??"":cell.getAttribute("t")==="inlineStr"?Array.from(cell.getElementsByTagNameNS("*","t")).map(t=>t.textContent??"").join(""):value).trim();
      }
      if(!columns) {
        const place=c.find(v=>/^LOCAL(?:s*(?:NOM|N°|d+))?s*:/i.test(v??""));
        if(place){
          const exact=place.replace(/^LOCAL(?:s*(?:NOM|N°|d+))?s*:s*(?:d+s+)?/i,"").trim();
          if(exact && exact.length<=160)office=exact;
        }
        const name=c.findIndex(v=>normalize(v??"").startsWith("DESCRIPTION"));
        const code=c.findIndex(v=>normalize(v??"")==="CODEDUBIEN");
        const note=c.findIndex(v=>normalize(v??"").startsWith("OBSERVATION"));
        if(name>=0 && code>=0 && note>=0) columns={name,code,note};
        continue;
      }
      const name=c[columns.name]??"", sourceCode=c[columns.code]??"";
      if(!name||name.length>180||(!/^\d+[.)]?$/.test(c[0]??"")&&!/^CTRS/i.test(sourceCode)))continue;
      const owner=/\bbailleur\b/i.test(c[columns.note]??"")?"BAILLEUR":"CABINET";
      const physicalRow=Number(row.getAttribute("r"));
      if(!Number.isInteger(physicalRow)||physicalRow<1||physicalRow>999) continue;
      out.push({code:(owner==="CABINET"?"CTRS-INV-2026-":"CTRS-BAIL-2026-")+String(idx+1).padStart(2,"0")+"-"+String(physicalRow).padStart(3,"0"),name,office,owner,sourceCode});
    }
  }
  if(!out.length || out.length>300) throw new Error("Aucune liste de matériel reconnue.");
  return out;
}

export default function AssetIntake({assets,onComplete}:{assets:Array<{assetNumber:string;name:string;location:string|null}>;onComplete:(row:AssetIntakeRow)=>void}){
  const [rows,setRows]=useState<AssetIntakeRow[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const searches=await Promise.all([originalFile,"FICHE DES IMMO","Cabinet Transparency mat bureau"].map(q=>apiRequest<Array<{id:string;originalName:string;title:string}>>("/archives?q="+encodeURIComponent(q))));
        const doc=searches.flat().find(d=>normalize(d.originalName)===normalize(originalFile)) ?? searches.flat().find(d=>/\.xlsx$/i.test(d.originalName)&&(/FICHEDESIMMO/.test(normalize(d.originalName))||normalize(d.title)==="CABINETTRANSPARENCYMATBUREAU"));
        if(!doc) return;
        const content=await apiRequestBlob("/archives/"+encodeURIComponent(doc.id)+"/content");
        const data=await readOriginal(content);
        if(active)setRows(data);
      }catch{if(active)setError("Le relevé des biens à compléter n’a pas pu être chargé.");}
    }
    void load();
    return ()=>{active=false;};
  },[]);
  if(!rows.length)return error?<p className="px-4 py-2 text-sm text-amber-800">{error}</p>:null;
  const serials=new Set(assets.map(x=>normalize(x.assetNumber)));
  const names=new Set(assets.map(x=>officeKey(x.location??"")+":"+normalize(x.name)));
  const pending=rows.filter(x=>x.owner==="CABINET"&&!serials.has(normalize(x.code))&&(!x.sourceCode||!serials.has(normalize(x.sourceCode)))&&!["BUREAUIT","CUISINE"].includes(officeKey(x.office))&&!names.has(officeKey(x.office)+":"+normalize(x.name)));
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

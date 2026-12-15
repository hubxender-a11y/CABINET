import { assetOfficeKey } from "./fixed-asset-offices";

type OfficePrintAsset = {
  location?: string | null;
  assetNumber: string;
  name: string;
  category: string;
  quantity: number;
  status: string;
  serialNumber?: string | null;
  assignedTo?: string | null;
  acquiredAt?: string | null;
};

type PrintHeader = { name: string; logo: string; identifiers: string; address: string; filters: string };

export function officeAssetsForPrint<T extends OfficePrintAsset>(assets: readonly T[], key?: string): T[] {
  return assets.filter(asset => key === undefined || assetOfficeKey(asset.location) === key)
    .sort((a,b) => a.assetNumber.localeCompare(b.assetNumber, "fr", { numeric: true }));
}

export function printOfficeAssets(label: string, assets: readonly OfficePrintAsset[], statusLabel: (status: string) => string, header: PrintHeader) {
  if (!assets.length) return false;
  const popup = window.open("", "_blank");
  if (!popup) return false;
  popup.opener = null;
  const doc = popup.document;
  doc.documentElement.lang = "fr";
  doc.title = "Liste du matériel - " + label;
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, value?: string) {
    const element = doc.createElement(tag);
    if (value !== undefined) element.textContent = value;
    parent.append(element);
    return element;
  }
  add(doc.head, "style", "@page{size:A4 landscape;margin:11mm}*{box-sizing:border-box}body{margin:24px auto;padding:0 16px;max-width:1150px;font:11pt system-ui,sans-serif;color:#172321}h1{font-size:19pt;margin:.25em 0}p{margin:.4em 0 1em}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #bac4c7;text-align:left;padding:6px;overflow-wrap:anywhere}th{background:#eef2f3}th:nth-child(6),td:nth-child(6){text-align:right}tr{break-inside:avoid}thead{display:table-header-group}button{font:inherit;padding:8px 14px;margin-bottom:16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}h1{break-after:avoid}}.company{border-bottom:2px solid #003367;padding-bottom:8px;margin-bottom:12px}.company img{display:block;max-height:18mm;max-width:65mm;object-fit:contain;margin-bottom:4px}.company p{margin:2px 0;font-size:9pt}");
  const main = add(doc.body,"main");
  const print = add(main,"button","Imprimer / Enregistrer en PDF");
  print.type = "button";
  print.onclick = () => popup.print();
  const company = add(main,"header");company.className="company";
  if(header.logo){
    try {
      const logo = new URL(header.logo, window.location.origin);
      if (logo.protocol === "https:" || (logo.protocol === "http:" && logo.origin === window.location.origin) || /^data:image\/(png|jpeg|webp|gif);base64,/i.test(header.logo)) {
        const img = add(company,"img");img.alt = "Logo " + header.name;img.referrerPolicy = "no-referrer";
        print.disabled = true;
        const ready = () => { print.disabled = false; };
        img.onload = ready; img.onerror = () => { img.remove(); ready(); };
        popup.setTimeout(ready,4000);img.src=logo.href;
      }
    } catch { /* Invalid logo: keep the company name. */ }
  }
  add(company,"strong",header.name);
  if(header.identifiers) add(company,"p",header.identifiers);
  if(header.address) add(company,"p",header.address);
  add(main,"h1","Liste du matériel par bureau");
  add(main,"p","Périmètre : "+label);
  if(header.filters) add(main,"p",header.filters);
  add(main,"p",assets.length+" fiche(s) · "+new Intl.DateTimeFormat("fr-CD",{dateStyle:"long",timeZone:"Africa/Kinshasa"}).format(new Date()));
  const table = add(main,"table");
  const heads = add(add(table,"thead"),"tr");
  for (const name of ["N°","Code inventaire","Désignation","Compte / catégorie","N° de série","Quantité","État","Bureau","Affecté à","Acquisition"]) {
    add(heads,"th",name).scope = "col";
  }
  const body = add(table,"tbody");
  for (const [index,asset] of assets.entries()) {
    const row = add(body,"tr");
    for (const value of [index+1,asset.assetNumber,asset.name,asset.category,asset.serialNumber || "–",asset.quantity,statusLabel(asset.status),asset.location || "–",asset.assignedTo || "–",asset.acquiredAt?.slice(0,10).split("-").reverse().join("/") || "–"]) {
      add(row,"td",String(value));
    }
  }
  popup.focus();
  return true;
}

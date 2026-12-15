import { assetOfficeKey } from "./fixed-asset-offices";

type OfficePrintAsset = {
  location?: string | null;
  assetNumber: string;
  name: string;
  category: string;
  quantity: number;
  status: string;
};

export function officeAssetsForPrint<T extends OfficePrintAsset>(assets: readonly T[], key: string): T[] {
  return assets.filter(asset => assetOfficeKey(asset.location) === key)
    .sort((a,b) => a.assetNumber.localeCompare(b.assetNumber, "fr", { numeric: true }));
}

export function printOfficeAssets(label: string, assets: readonly OfficePrintAsset[], statusLabel: (status: string) => string) {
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
  add(doc.head, "style", "@page{size:A4 portrait;margin:13mm}*{box-sizing:border-box}body{margin:24px auto;padding:0 16px;max-width:950px;font:11pt system-ui,sans-serif;color:#172321}h1{font-size:19pt;margin:.25em 0}p{margin:.4em 0 1em}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #bac4c7;text-align:left;padding:6px;overflow-wrap:anywhere}th{background:#eef2f3}th:nth-child(5),td:nth-child(5){text-align:right}tr{break-inside:avoid}thead{display:table-header-group}button{font:inherit;padding:8px 14px;margin-bottom:16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}h1{break-after:avoid}}");
  const main = add(doc.body,"main");
  const print = add(main,"button","Imprimer / Enregistrer en PDF");
  print.type = "button";
  print.onclick = () => popup.print();
  add(main,"h1","Liste du matériel par bureau");
  add(main,"p","Bureau : "+label);
  add(main,"p",assets.length+" fiche(s) · "+new Intl.DateTimeFormat("fr-CD",{dateStyle:"long",timeZone:"Africa/Kinshasa"}).format(new Date()));
  const table = add(main,"table");
  const heads = add(add(table,"thead"),"tr");
  for (const name of ["N°","Code inventaire","Désignation","Compte / catégorie","Quantité","État"]) {
    add(heads,"th",name).scope = "col";
  }
  const body = add(table,"tbody");
  for (const [index,asset] of assets.entries()) {
    const row = add(body,"tr");
    for (const value of [index+1,asset.assetNumber,asset.name,asset.category,asset.quantity,statusLabel(asset.status)]) {
      add(row,"td",String(value));
    }
  }
  popup.focus();
  return true;
}

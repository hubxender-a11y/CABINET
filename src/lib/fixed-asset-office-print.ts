import { assetOfficeKey } from "./fixed-asset-offices";

type OfficePrintAsset = {
  location?: string | null;
  assetNumber: string;
  name: string;
  locationCode?: string | null;
  physicalCondition?: string | null;
  notes?: string | null;
  quantity: number;
  acquiredAt?: string | null;
  acquisitionCost?: string | null;
  currency?: string | null;
};

export const assetPhysicalConditions = [
  ["VERY_GOOD", "Très bon état"], ["GOOD", "Bon état"], ["POOR", "Mauvais état"],
] as const;

export function physicalConditionLabel(value?: string | null) {
  return assetPhysicalConditions.find(([code]) => code === value)?.[1] ?? "Non renseigné";
}

type PrintHeader = { name: string; logo: string; identifiers: string; address: string; filters: string; year: string; singleOffice?: boolean };

export function officeAssetsForPrint<T extends OfficePrintAsset>(assets: readonly T[], key?: string): T[] {
  return assets.filter(asset => key === undefined || assetOfficeKey(asset.location) === key)
    .sort((a,b) => a.assetNumber.localeCompare(b.assetNumber, "fr", { numeric: true }));
}

export function inventorySheetTitle(year: string | number) {
  return "Fiche d’inventaire pour IMMO " + year;
}

export function inventoryAcquisitionYear(date?: string | null, fallback?: number) {
  const year = date?.match(/^([0-9]{4})(?:-|$)/)?.[1];
  return year || (fallback && /^[0-9]{4}$/.test(String(fallback)) ? String(fallback) : "—");
}

export function inventoryLocalNumber(rows: readonly { locationCode?: string | null }[]) {
  const valid = [...new Set(rows.map(row => row.locationCode?.trim() ?? "").filter(code => /^[0-9]+$/.test(code)))];
  return valid.length === 1 ? valid[0] : valid.length ? "Plusieurs numéros" : "Non renseigné";
}

export function shortInventoryObservation(value?: string | null) {
  const line = value?.trim().replace(/\s+/g, " ") ?? "";
  return line.length > 120 ? line.slice(0, 119).trimEnd() + "…" : line;
}

export function inventoryUsdValue(value: string | number | null | undefined, currency?: string | null) {
  if (currency !== "USD" || value == null || String(value).trim() === "") return "";
  const amount = Number(value);
  return Number.isFinite(amount) ? new Intl.NumberFormat("fr-CD", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) : "";
}

function acquisitionCostLabel(asset: OfficePrintAsset): string {
  return inventoryUsdValue(asset.acquisitionCost, asset.currency);
}

export function printOfficeAssets(label: string, assets: readonly OfficePrintAsset[], header: PrintHeader) {
  if (!assets.length) return false;
  const popup = window.open("", "_blank");
  if (!popup) return false;
  popup.opener = null;
  const doc = popup.document;
  doc.documentElement.lang = "fr";
  const title = inventorySheetTitle(header.year);
  doc.title = title;
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, value?: string) {
    const element = doc.createElement(tag);
    if (value !== undefined) element.textContent = value;
    parent.append(element);
    return element;
  }
  add(doc.head, "style", "@page{size:A4 landscape;margin:11mm}*{box-sizing:border-box}body{margin:24px auto;padding:0 16px;max-width:1150px;font:11pt system-ui,sans-serif;color:#172321}h1{font-size:19pt;margin:.25em 0}p{margin:.4em 0 1em}table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:9pt}th,td{border:1px solid #bac4c7;text-align:left;padding:5px;vertical-align:top;overflow-wrap:anywhere}th{background:#eef2f3}.numeric{text-align:right;white-space:nowrap}tr{break-inside:avoid}thead{display:table-header-group}button{font:inherit;padding:8px 14px;margin-bottom:16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}h1{break-after:avoid}}.company{border-bottom:2px solid #003367;padding-bottom:8px;margin-bottom:12px}.company img{display:block;max-height:18mm;max-width:65mm;object-fit:contain;margin-bottom:4px}.company p{margin:2px 0;font-size:9pt}.local-meta{margin:0 0 9px}.local-meta p{margin:2px 0}.local-meta strong{font-weight:700}");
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
  add(main,"h1",title);
  const locationCodes = [...new Set(assets.map(asset => asset.locationCode?.trim()).filter(Boolean))];
  const localMeta = add(main, "div");
  localMeta.className = "local-meta";
  if (header.singleOffice) {
    add(localMeta, "p", "Local : " + inventoryLocalNumber(assets));
    add(localMeta, "p", "Nom du local : " + label);
  } else {
    add(localMeta, "p", label);
  }
  if(header.filters) add(main,"p",header.filters);
  const table = add(main,"table");
  const locationsInRows = !header.singleOffice || locationCodes.length > 1;
  const group = add(table,"colgroup");
  const widths = locationsInRows ? [4, 23, 10, 6, 10, 14, 11, 10, 12] : [4, 30, 11, 7, 11, 12, 11, 14];
  for (const width of widths) add(group,"col").style.width = width + "%";
  const heads = add(add(table,"thead"),"tr");
  const names = ["N°", "Désignation de l’article", "Code du bien", "Quantité", "État",
    ...(locationsInRows ? ["Local"] : []), "Année d’acquisition",
    "Valeur (USD)", "Observation"];
  for (const name of names) add(heads,"th",name).scope = "col";
  const body = add(table,"tbody");
  for (const [index,asset] of assets.entries()) {
    const row = add(body,"tr");
    const local = [asset.locationCode?.trim(), asset.location?.trim()].filter(Boolean).join(" · ") || "—";
    const values = [index+1, asset.name, asset.assetNumber, asset.quantity, physicalConditionLabel(asset.physicalCondition),
      ...(locationsInRows ? [local] : []), inventoryAcquisitionYear(asset.acquiredAt),
      acquisitionCostLabel(asset), shortInventoryObservation(asset.notes)];
    for (const [column,value] of values.entries()) {
      const cell = add(row,"td",String(value));
      if (names[column] === "Quantité" || names[column].startsWith("Valeur (")) cell.className = "numeric";
      if (names[column] === "Observation") cell.style.maxWidth = "35mm";
    }
  }
  if (assets.some(asset => asset.currency && asset.currency !== "USD")) add(main, "p", "Les anciennes valeurs dans une autre devise ne sont pas reprises dans les montants USD.");
  popup.focus();
  return true;
}

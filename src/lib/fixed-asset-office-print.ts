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

export const inventoryVisaLabels = {
  local: "Visa du responsable du local",
  administration: "Visa de la chargée de l’administration",
  managingPartner: "Visa de l’associé gérant",
} as const;

export const inventoryConditionLegend = [
  ["TB", "Très bien"], ["B", "Bon"], ["MR", "Mauvais à réparer"], ["MD", "Mauvais à déclasser"],
  ["M", "Mauvais état, à préciser"], ["NR", "Non renseigné"],
] as const;

export function inventoryConditionCode(value?: string | null) {
  switch (value) {
    case "VERY_GOOD": case "TB": return "TB";
    case "GOOD": case "B": return "B";
    case "MR": return "MR";
    case "MD": return "MD";
    case "POOR": return "M";
    default: return "NR";
  }
}

export function inventoryConditionTotals(rows: readonly { quantity: number; physicalCondition?: string | null; condition?: string | null }[]) {
  const counts = { TB: 0, B: 0, MR: 0, MD: 0, M: 0, NR: 0 };
  for (const row of rows) counts[inventoryConditionCode(row.condition ?? row.physicalCondition)] += row.quantity;
  return inventoryConditionLegend.map(([code, label]) => ({ code, label, quantity: counts[code] }));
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

export function inventoryPrintColumns(codes: readonly string[], includeLocal: boolean) {
  const longest = codes.reduce((n, code) => Math.max(n, [...code].length), 0);
  const extra = Math.min(includeLocal ? 8 : 12, Math.max(0, Math.ceil((longest - 16) / 4)));
  const columns = includeLocal
    ? [4, 22 - extra, 11 + extra, 6, 9, 13, 12, 12, 11]
    : [4, 29 - extra, 12 + extra, 7, 11, 12, 12, 13];
  return { columns, code: columns[2], value: columns.at(-2)! };
}

export function inventoryOneLineSize(text: string, widthPercent: number, maxPointSize: number) {
  const availablePoints = (265 * widthPercent / 100 - 4) * 72 / 25.4;
  // Monospace glyphs fit within the print cell, including long unbroken codes.
  const units = [...text].reduce((sum, char) => sum + (/[^\u0000-\u00ff]/.test(char) ? 1.1 : 0.66), 0);
  return Math.min(maxPointSize, Math.floor(10 * availablePoints / Math.max(units, 1)) / 10) + "pt";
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
  add(doc.head, "style", "@page{size:A4 landscape;margin:11mm}*{box-sizing:border-box}body{margin:24px auto;padding:0 16px;max-width:1150px;font:11pt system-ui,sans-serif;color:#172321}h1{font-size:19pt;margin:.25em 0}p{margin:.4em 0 1em}table{border-collapse:collapse;table-layout:fixed;width:100%;min-width:750px;font-size:9pt}th,td{border:1px solid #bac4c7;text-align:left;padding:5px;vertical-align:top;overflow-wrap:anywhere}th{background:#eef2f3}.numeric{text-align:right;white-space:nowrap}.inventory-inline{white-space:nowrap;overflow-wrap:normal}.inventory-inline-code,.inventory-inline-value{font-family:Consolas," + "ui-monospace,monospace;font-variant-numeric:tabular-nums}.inventory-inline-year{text-align:center;font-variant-numeric:tabular-nums}tr{break-inside:avoid}thead{display:table-header-group}button{font:inherit;padding:8px 14px;margin-bottom:16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}table{min-width:0}h1{break-after:avoid}.visa-options{display:none}}.company{border-bottom:2px solid #003367;padding-bottom:8px;margin-bottom:12px}.company img{display:block;max-height:18mm;max-width:65mm;object-fit:contain;margin-bottom:4px}.company p{margin:2px 0;font-size:9pt}.local-meta{margin:0 0 9px}.local-meta p{margin:2px 0}.local-meta strong{font-weight:700}.inventory-condition-totals{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:8pt;margin:8px 0 12px;break-inside:avoid}.inventory-visa{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10mm;margin-top:10mm;break-inside:avoid}.inventory-visa article{text-align:center;min-height:24mm;font-size:9pt;border:1px solid #bac4c7;padding:7px;overflow-wrap:anywhere}.inventory-visa p{margin:1mm 0 0}.inventory-visa .ink-line{border-bottom:1px solid #526573;margin:9mm auto 0;width:80%}.visa-options{margin:0 0 17px;padding:9px 12px;border:1px solid #bac4c7}.visa-options label{display:inline-grid;gap:4px;margin:6px 12px 2px 0;font-size:9pt}.visa-options input{padding:5px 7px;font:inherit}");
  const main = add(doc.body,"main");
  const print = add(main,"button","Imprimer / Enregistrer en PDF");
  print.type = "button";
  print.onclick = () => popup.print();
  const visaControls = add(main, "details");
  visaControls.className = "visa-options";
  add(visaControls, "summary", "Noms des signataires (facultatif, signature sur papier)");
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
  const layout = inventoryPrintColumns(assets.map(asset => asset.assetNumber), locationsInRows);
  for (const width of layout.columns) add(group,"col").style.width = width + "%";
  const heads = add(add(table,"thead"),"tr");
  const names = ["N°", "Désignation de l’article", "Code du bien", "Quantité", "État",
    ...(locationsInRows ? ["Local"] : []), "Année d’acquisition",
    "Valeur (USD)", "Observation"];
  for (const name of names) {
    const cell = add(heads,"th",name);
    cell.scope = "col";
    if (name === "Code du bien" || name === "Année d’acquisition" || name === "Valeur (USD)") {
      cell.className = "inventory-inline";
      cell.style.fontSize = "8pt";
    }
  }
  const body = add(table,"tbody");
  for (const [index,asset] of assets.entries()) {
    const row = add(body,"tr");
    const local = [asset.locationCode?.trim(), asset.location?.trim()].filter(Boolean).join(" · ") || "—";
    const values = [index+1, asset.name, asset.assetNumber, asset.quantity, asset.physicalCondition ? "(" + inventoryConditionCode(asset.physicalCondition) + ") " + physicalConditionLabel(asset.physicalCondition) : "Non renseigné",
      ...(locationsInRows ? [local] : []), inventoryAcquisitionYear(asset.acquiredAt),
      acquisitionCostLabel(asset), shortInventoryObservation(asset.notes)];
    for (const [column,value] of values.entries()) {
      const cell = add(row,"td",String(value));
      if (names[column] === "Quantité" || names[column].startsWith("Valeur (")) cell.className = "numeric";
      if (names[column] === "Code du bien") {
        cell.className = "inventory-inline inventory-inline-code";
        cell.style.fontSize = inventoryOneLineSize(String(value), layout.code, 8.5);
      }
      if (names[column] === "Année d’acquisition") cell.className = "inventory-inline inventory-inline-year";
      if (names[column] === "Valeur (USD)") {
        cell.className = "numeric inventory-inline inventory-inline-value";
        cell.style.fontSize = inventoryOneLineSize(String(value), layout.value, 8);
      }
      if (names[column] === "Observation") cell.style.maxWidth = "35mm";
    }
  }
  if (assets.some(asset => asset.currency && asset.currency !== "USD")) add(main, "p", "Les anciennes valeurs dans une autre devise ne sont pas reprises dans les montants USD.");
  const recap = add(main,"div");
  recap.className = "inventory-condition-totals";
  add(recap,"strong","Quantités par état :");
  for (const item of inventoryConditionTotals(assets)) {
    if ((item.code === "M" || item.code === "NR") && !item.quantity) continue;
    add(recap,"span","(" + item.code + ") " + item.label + " : " + item.quantity);
  }
  const visaGrid = add(main,"section");
  visaGrid.className = "inventory-visa";
  for (const title of Object.values(inventoryVisaLabels)) {
    const visa = add(visaGrid,"article");
    add(visa,"strong",title);
    const name = add(visa,"p","Nom : __________________");
    add(visa,"div").className = "ink-line";
    add(visa,"small","Signature");
    const label = add(visaControls,"label", title);
    const input = add(label,"input");
    input.type = "text";
    input.maxLength = 120;
    input.placeholder = "Nom et prénom";
    input.addEventListener("input", () => { name.textContent = input.value.trim() ? "Nom : " + input.value.trim() : "Nom : __________________"; });
  }
  popup.focus();
  return true;
}

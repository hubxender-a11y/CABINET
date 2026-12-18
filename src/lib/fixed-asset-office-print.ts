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

// A measured item retains its registry record; square metres are not inventory units.
const surfaceLine = /^\s*Surface\s*:\s*(\d+(?:[.,]\d+)?)\s*m²\s*$/i;
export function inventorySurface(name: string, observation?: string | null): string | undefined {
  if (name.trim().toLocaleUpperCase("fr") !== "CLOISONNEMENT") return;
  const match = observation?.split(/\r?\n/).map(line => surfaceLine.exec(line)).find(Boolean);
  if (!match) return;
  const area = Number(match[1].replace(",", "."));
  if (Number.isFinite(area) && area > 0) return new Intl.NumberFormat("fr", { maximumFractionDigits: 6 }).format(area) + " m²";
}

export function inventoryPrintObservation(name: string, observation?: string | null) {
  return shortInventoryObservation(inventorySurface(name, observation)
    ? observation?.split(/\r?\n/).filter(line => !surfaceLine.test(line)).join("\n")
    : observation);
}

export const assetPhysicalConditions = [
  ["VERY_GOOD", "Très bon état"], ["GOOD", "Bon état"], ["POOR", "Mauvais état"],
] as const;

export function physicalConditionLabel(value?: string | null) {
  return assetPhysicalConditions.find(([code]) => code === value)?.[1] ?? "Non renseigné";
}

export type OfficePrintVariant = "complete" | "quantities-only" | "values-only";

type PrintHeader = { variant?: OfficePrintVariant; name: string; logo: string; identifiers: string; address: string; filters: string; year: string; singleOffice?: boolean; signatories?: InventoryVisaNames; localResponsible?: (officeKey: string) => string | undefined };

export type InventoryVisaNames = { local?: string; administration?: string; managingPartner?: string };

export function inventoryLocalResponsible(rows: readonly { assignedTo?: string | null }[]): string | undefined {
  const names = new Map<string, string>();
  for (const row of rows) {
    const name = row.assignedTo?.trim().replace(/\s+/g, " ");
    if (name) names.set(name.toLocaleLowerCase("fr"), name);
  }
  return names.size === 1 ? names.values().next().value : undefined;
}

export function officeAssetsForPrint<T extends OfficePrintAsset>(assets: readonly T[], key?: string): T[] {
  return assets.filter(asset => key === undefined || assetOfficeKey(asset.location) === key)
    .sort((a,b) => a.assetNumber.localeCompare(b.assetNumber, "fr", { numeric: true }));
}

// Preview only: use the full register in grouped print order before applying any filters.
export function previewCtrsAssetUnitCodes<T extends OfficePrintAsset & { id: string }>(rows: readonly T[]): ReadonlyMap<string, string> {
  const nextByAccount = new Map<string, number>();
  const preview = new Map<string, string>();
  const formatUnit = (unit: number) => String(unit).padStart(2, "0");
  const ordered = officePrintBlocks(officeAssetsForPrint(rows)).flatMap(block => block.assets);
  for (const asset of ordered) {
    const match = /^(CTRS\/01\/\d+\/(\d+(?:\.\d+)*))\/\d+$/.exec(asset.assetNumber);
    if (!match || !Number.isSafeInteger(asset.quantity) || asset.quantity < 1 || asset.quantity > 100000 || preview.has(asset.id)) continue;
    const [, prefix, account] = match;
    const start = nextByAccount.get(account) ?? 1;
    const end = start + asset.quantity - 1;
    if (!Number.isSafeInteger(end + 1)) continue;
    const first = formatUnit(start);
    const suffix = asset.quantity === 1 ? first : [
      first + "-" + formatUnit(start + 1),
      ...Array.from({ length: asset.quantity - 2 }, (_, index) => formatUnit(start + index + 2)),
    ].join(", ");
    preview.set(asset.id, prefix + "/" + suffix);
    nextByAccount.set(account, end + 1);
  }
  return preview;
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

export function inventoryPrintTitle(year: string | number) {
  return "FICHE D’INVENTAIRE DES IMMOBILISATIONS AU 31 DÉCEMBRE " + year;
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

const INVENTORY_PRINT_WIDTH_MM = 265;
const INVENTORY_CELL_INSET_MM = 4;
export const OFFICE_PRINT_CODE_POINT_SIZE = 9;

function inventoryInlineUnits(text: string) {
  return [...text].reduce((sum, char) => sum + (/[^\u0000-\u00ff]/.test(char) ? 1.1 : 0.66), 0);
}

export function inventoryPrintColumns(codes: readonly string[], includeLocal: boolean, emphasizeCode = false) {
  if (emphasizeCode && !includeLocal) {
    const longest = codes.reduce((width, code) => Math.max(width, inventoryInlineUnits(code)), 0);
    const neededMm = longest * OFFICE_PRINT_CODE_POINT_SIZE * 25.4 / 72 + INVENTORY_CELL_INSET_MM;
    const code = Math.max(16, Math.min(26, Math.ceil(neededMm * 100 / INVENTORY_PRINT_WIDTH_MM)));
    const columns = [4, 41 - code, code, 7, 11, 12, 12, 13];
    return { columns, code, value: 12 };
  }
  const longest = codes.reduce((n, code) => Math.max(n, [...code].length), 0);
  const extra = Math.min(includeLocal ? 8 : 12, Math.max(0, Math.ceil((longest - 16) / 4)));
  const columns = includeLocal
    ? [4, 22 - extra, 11 + extra, 6, 9, 13, 12, 12, 11]
    : [4, 29 - extra, 12 + extra, 7, 11, 12, 12, 13];
  return { columns, code: columns[2], value: columns.at(-2)! };
}

type InventoryColumnRule = { min: number; max: number; weight: number; inline?: boolean; mono?: boolean; size?: number };

export function officeInventoryColumnWidths(headers: readonly string[], rows: readonly (readonly (string | number)[])[], includeLocal: boolean, variant: OfficePrintVariant = "complete") {
  const allRules: InventoryColumnRule[] = [
    { min: 4, max: 7, weight: 0.4, inline: true },
    { min: 17, max: 43, weight: 1.5 },
    { min: 13, max: 34, weight: 1.4, inline: true, mono: true },
    { min: 6, max: 10, weight: 0.5, inline: true },
    { min: 9, max: 17, weight: 0.9 },
    ...(includeLocal ? [{ min: 9, max: 18, weight: 0.8 }] : []),
    { min: 12, max: 14, weight: 0.5, inline: true, size: 8 },
    { min: 9, max: 23, weight: 1.2, inline: true, mono: true },
    { min: 9, max: 24, weight: 1 },
  ];
  const rules = allRules.filter((_, index) =>
    !(variant === "values-only" && index === 3) &&
    !(variant === "quantities-only" && index === allRules.length - 2));
  const asPercent = (units: number, points: number) =>
    (units * points * 25.4 / 72 + INVENTORY_CELL_INSET_MM) * 100 / INVENTORY_PRINT_WIDTH_MM;
  const aims = rules.map((rule, index) => {
    let target = asPercent(headers[index].length * 0.56, rule.size ?? 9);
    for (const row of rows) {
      const content = String(row[index] ?? "");
      const units = rule.mono ? inventoryInlineUnits(content) : [...content].length * 0.53;
      target = Math.max(target, asPercent(units, rule.size ?? 9));
    }
    return Math.min(rule.max, Math.max(rule.min, target));
  });
  const widths = rules.map(rule => rule.min);
  const fill = (limits: readonly number[], share = 1) => {
    let remaining = (100 - widths.reduce((a, b) => a + b, 0)) * share;
    while (remaining > 0.00001) {
      const weights = rules.map((rule, i) => limits[i] - widths[i] > 0.00001 ? rule.weight * (limits[i] - widths[i]) : 0);
      const total = weights.reduce((a, b) => a + b, 0);
      if (!total) break;
      const before = remaining;
      for (const [i, weight] of weights.entries()) {
        if (!weight) continue;
        const grant = Math.min(limits[i] - widths[i], before * weight / total);
        widths[i] += grant;
        remaining -= grant;
      }
    }
  };
  // Fit codes and figures first; give the rest to the columns that need room.
  fill(aims.map((width, i) => rules[i].inline ? width : widths[i]), 0.72);
  fill(aims);
  fill(widths.map((width, i) => i === 1 ? rules[i].max : width));
  fill(rules.map(rule => rule.max));
  return widths;
}

export function inventoryOneLineSize(text: string, widthPercent: number, maxPointSize: number) {
  const availablePoints = (INVENTORY_PRINT_WIDTH_MM * widthPercent / 100 - INVENTORY_CELL_INSET_MM) * 72 / 25.4;
  // Monospace glyphs fit within the print cell, including long unbroken codes.
  const units = inventoryInlineUnits(text);
  return Math.min(maxPointSize, Math.floor(10 * availablePoints / Math.max(units, 1)) / 10) + "pt";
}

function officePrintBlocks<T extends OfficePrintAsset>(assets: readonly T[]) {
  const knownCodes = new Map<string, Set<string>>();
  for (const asset of assets) {
    const name = assetOfficeKey(asset.location);
    const code = asset.locationCode?.trim();
    if (!name || !code) continue;
    const codes = knownCodes.get(name) ?? new Set<string>();
    codes.add(code);
    knownCodes.set(name, codes);
  }
  const blocks = new Map<string, { label: string; assets: T[] }>();
  for (const asset of assets) {
    const name = assetOfficeKey(asset.location);
    const known = knownCodes.get(name);
    const code = asset.locationCode?.trim() || (known?.size === 1 ? [...known][0] : "");
    const key = JSON.stringify([name, code]);
    const block = blocks.get(key) ?? { label: asset.location?.trim().replace(/\s+/g, " ") || "Local non renseigné", assets: [] };
    block.assets.push(asset);
    blocks.set(key, block);
  }
  return [...blocks.values()].sort((first, second) =>
    Number(first.label === "Local non renseigné") - Number(second.label === "Local non renseigné") ||
    first.label.localeCompare(second.label, "fr", { numeric: true }) ||
    inventoryLocalNumber(first.assets).localeCompare(inventoryLocalNumber(second.assets), "fr", { numeric: true }),
  );
}

export function printOfficeAssets(label: string, assets: readonly OfficePrintAsset[], header: PrintHeader) {
  if (!assets.length) return false;
  const popup = window.open("", "_blank");
  if (!popup) return false;
  const printWindow: Window = popup;
  printWindow.opener = null;
  const doc = printWindow.document;
  doc.documentElement.lang = "fr";
  const title = inventoryPrintTitle(header.year);
  doc.title = title.toLocaleUpperCase("fr");
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, value?: string) {
    const element = doc.createElement(tag);
    if (value !== undefined) element.textContent = tag === "style" ? value : value.toLocaleUpperCase("fr");
    parent.append(element);
    return element;
  }
  add(doc.head, "style", "@page{size:A4 landscape;margin:11mm}*{box-sizing:border-box}body{margin:24px auto;padding:0 16px;max-width:1150px;font:11pt system-ui,sans-serif;color:#172321}h1{font-size:19pt;margin:.25em 0;text-align:center}p{margin:.4em 0 1em}table{border-collapse:collapse;table-layout:fixed;width:100%;min-width:750px;font-size:9pt}th,td{border:1px solid #bac4c7;text-align:left;padding:5px;vertical-align:top;overflow-wrap:anywhere}th{background:#eef2f3}.numeric{text-align:right;white-space:nowrap}.inventory-inline{white-space:nowrap;overflow-wrap:normal}.inventory-inline-code,.inventory-inline-value{font-family:Consolas," + "ui-monospace,monospace;font-variant-numeric:tabular-nums}.inventory-inline-year{text-align:center;font-variant-numeric:tabular-nums}tr{break-inside:avoid}thead{display:table-header-group}button{font:inherit;padding:8px 14px;margin-bottom:16px;cursor:pointer}@media print{body{margin:0;padding:0;max-width:none}button{display:none}table{min-width:0}h1{break-after:avoid}}.company{border-bottom:2px solid #003367;padding-bottom:8px;margin-bottom:12px}.company img{display:block;max-height:18mm;max-width:65mm;object-fit:contain;margin-bottom:4px}.company p{margin:2px 0;font-size:9pt}.local-meta{margin:0 0 9px}.local-meta p{margin:2px 0}.local-meta strong{font-weight:700}.inventory-condition-totals{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:8pt;margin:8px 0 12px;break-inside:avoid}.inventory-visa{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10mm;margin-top:10mm;break-inside:avoid}.inventory-visa article{text-align:center;min-height:24mm;font-size:9pt;padding:4px;overflow-wrap:anywhere}.inventory-visa small{display:block;margin-top:15mm;color:#40526a}");
  const documentBody = add(doc.body,"main");
  const print = add(documentBody,"button","Imprimer / Enregistrer en PDF");
  print.type = "button";
  print.onclick = () => popup.print();
  const grouped = !header.singleOffice;
  add(doc.head, "style", ".company .inventory-general-title{margin:4px 0 0;text-align:center;font-size:10pt;font-weight:700;color:#003367}.office-print-block+.office-print-block{margin-top:30px}@media print{.office-print-block+.office-print-block{page-break-before:always;break-before:page;margin-top:0}.inventory-print-footer{page-break-inside:avoid;break-inside:avoid}.inventory-print-footer .inventory-visa{margin-top:5mm}.inventory-print-footer .inventory-visa small{margin-top:11mm}}");
  let pendingLogos = 0;
  const blocks = grouped ? officePrintBlocks(assets) : [{ label, assets }];
  for (const block of blocks) {
    const container = grouped ? add(documentBody, "section") : documentBody;
    if (grouped) container.className = "office-print-block";
    renderOffice(container, block.label, block.assets, grouped && block === blocks[0]);
  }
  popup.focus();
  return true;

  function renderOffice(main: HTMLElement, label: string, assets: readonly OfficePrintAsset[], showGeneralTitle: boolean) {
    const company = add(main,"header");company.className="company";
    if(header.logo){
      try {
        const logo = new URL(header.logo, window.location.origin);
        if (logo.protocol === "https:" || (logo.protocol === "http:" && logo.origin === window.location.origin) || /^data:image\/(png|jpeg|webp|gif);base64,/i.test(header.logo)) {
          const img = add(company,"img");img.alt = ("Logo " + header.name).toLocaleUpperCase("fr");img.referrerPolicy = "no-referrer";
          pendingLogos += 1;
          print.disabled = true;
          let readyCalled = false;
          const ready = () => {
            if (readyCalled) return;
            readyCalled = true;
            pendingLogos -= 1;
            print.disabled = pendingLogos > 0;
          };
          img.onload = ready; img.onerror = () => { img.remove(); ready(); };
          printWindow.setTimeout(ready,4000);img.src=logo.href;
        }
      } catch { /* Invalid logo: keep the company name. */ }
    }
    add(company,"strong",header.name);
    if(header.identifiers) add(company,"p",header.identifiers);
    if(header.address) add(company,"p",header.address);
    if (showGeneralTitle) add(company, "p", "INVENTAIRE GÉNÉRAL DU PATRIMOINE").className = "inventory-general-title";
    add(main,"h1",title);
    const locationCodes = [...new Set(assets.map(asset => asset.locationCode?.trim()).filter(Boolean))];
    const localMeta = add(main, "div");
    localMeta.className = "local-meta";
    add(localMeta, "p", "Local : " + inventoryLocalNumber(assets));
    add(localMeta, "p", "Nom du local : " + label);
    if(header.filters) add(main,"p",header.filters);
    const table = add(main,"table");
    const locationsInRows = locationCodes.length > 1;
    const variant = header.variant ?? "complete";
    const showQuantity = variant !== "values-only";
    const showValue = variant !== "quantities-only";
    const quantityLabel = assets.some(asset => inventorySurface(asset.name, asset.notes)) ? "Qté / surface" : "Quantité";
    const names = ["N°", "Désignation de l’article", "Code du bien", ...(showQuantity ? [quantityLabel] : []), "État",
      ...(locationsInRows ? ["Local"] : []), "Année d’acquisition",
      ...(showValue ? ["Valeur (USD)"] : []), "Observation"];
    const rows = assets.map((asset, index) => {
      const local = [asset.locationCode?.trim(), asset.location?.trim()].filter(Boolean).join(" · ") || "—";
      const surface = inventorySurface(asset.name, asset.notes);
      const designation = surface && !showQuantity ? asset.name.toLocaleUpperCase("fr") + " (" + surface + ")" : asset.name;
      return [index+1, designation, asset.assetNumber, ...(showQuantity ? [surface ?? asset.quantity] : []), asset.physicalCondition ? "(" + inventoryConditionCode(asset.physicalCondition) + ") " + physicalConditionLabel(asset.physicalCondition) : "Non renseigné",
        ...(locationsInRows ? [local] : []), inventoryAcquisitionYear(asset.acquiredAt),
        ...(showValue ? [acquisitionCostLabel(asset)] : []), inventoryPrintObservation(asset.name, asset.notes)];
    });
    const columns = officeInventoryColumnWidths(names, rows, locationsInRows, variant);
    const group = add(table,"colgroup");
    for (const width of columns) add(group,"col").style.width = width + "%";
    const heads = add(add(table,"thead"),"tr");
    for (const name of names) {
      const cell = add(heads,"th",name);
      cell.scope = "col";
      if (name === "Code du bien" || name === "Année d’acquisition" || name === "Valeur (USD)") {
        cell.className = "inventory-inline";
        if (name !== "Code du bien") cell.style.fontSize = "8pt";
      }
    }
    const body = add(table,"tbody");
    for (const values of rows) {
      const row = add(body,"tr");
      for (const [column,value] of values.entries()) {
        const cell = add(row,"td",String(value));
        if ((names[column] === quantityLabel && String(value).endsWith(" m²")) || (!showQuantity && column === 1 && String(value).endsWith(" m²)"))) cell.textContent = String(value);
        if (names[column] === quantityLabel || names[column].startsWith("Valeur (")) cell.className = "numeric";
        if (names[column] === "Code du bien") {
          cell.className = String(value).includes(",") ? "inventory-inline-code" : "inventory-inline inventory-inline-code";
          cell.style.fontSize = inventoryOneLineSize(String(value), columns[column], OFFICE_PRINT_CODE_POINT_SIZE);
        }
        if (names[column] === "Année d’acquisition") cell.className = "inventory-inline inventory-inline-year";
        if (names[column] === "Valeur (USD)") {
          cell.className = "numeric inventory-inline inventory-inline-value";
          cell.style.fontSize = inventoryOneLineSize(String(value), columns[column], 9);
        }
      }
    }
    const footer = add(main,"footer");
    footer.className = "inventory-print-footer";
    const recap = add(footer,"div");
    recap.className = "inventory-condition-totals";
    add(recap,"strong","état :");
    for (const item of inventoryConditionTotals(assets.filter(asset => !inventorySurface(asset.name, asset.notes)))) {
      if ((item.code === "M" || item.code === "NR") && !item.quantity) continue;
      add(recap,"span","(" + item.code + ") " + item.label + " : " + item.quantity);
    }
    const localKey = assetOfficeKey(assets[0]?.location);
    const signatories = { ...header.signatories, local: header.localResponsible
      ? (localKey ? header.localResponsible(localKey) : undefined)
      : (grouped ? undefined : header.signatories?.local) };
    const visaGrid = add(footer,"section");
    visaGrid.className = "inventory-visa";
    for (const key of Object.keys(inventoryVisaLabels) as (keyof InventoryVisaNames)[]) {
      const visa = add(visaGrid,"article");
      add(visa,"strong",inventoryVisaLabels[key]);
      const name = signatories[key];
      if (name) {
        const label = add(visa,"div",name);
        label.style.marginTop = "3mm";
      }
      add(visa,"small","Signature");
    }
  }
}

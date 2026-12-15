export type ImportAssetRow = {
  office: string; code: string; name: string; qty: number; state: string;
  date: string; amount: string; currency: string; note: string; line: number; landlord: boolean;
};
export function importKey(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
const titles = ["bureauoulocal","codedubien","designation","quantite","etatsource","anneesource","datedacquisitionretenue","valeuretdevisesource","observations","lignesource"];
export function parseAssetImport(value: string): ImportAssetRow[] {
  if (value.length > 1000000) throw new Error("Fichier trop volumineux (1 Mo maximum).");
  const sheet: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = value.replace(/^\uFEFF/, "");
  for (let i=0; i<src.length; i++) {
    const c = src[i];
    if (c === '"') {
      if (quoted && src[i+1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell) quoted = !quoted;
      else throw new Error("Guillemets non valides dans le CSV.");
    } else if (!quoted && (c === ";" || c === "\n" || c === "\r")) {
      row.push(cell.trim()); cell = "";
      if (c !== ";") {
        if (row.some(Boolean)) sheet.push(row);
        row = [];
        if (c === "\r" && src[i+1] === "\n") i++;
      }
    } else cell += c;
  }
  if (quoted) throw new Error("Guillemets non fermés dans le CSV.");
  if (cell || row.length) { row.push(cell.trim()); if (row.some(Boolean)) sheet.push(row); }
  const header = sheet.shift();
  if (!header || titles.some((v,i)=>importKey(header[i] ?? "").toLowerCase() !== v)) throw new Error("Utilisez le CSV de préparation Patrimoine, avec ses dix colonnes d’origine.");
  if (!sheet.length || sheet.length > 300) throw new Error("Le fichier doit contenir de 1 à 300 lignes.");
  return sheet.map((r,i)=>{
    if (r.length!==10) throw new Error("Nombre de colonnes incorrect à la ligne " + (i+2) + ".");
    const [office,code,name,quantity,state,,date,source,note,line] = r;
    const raw = source.replace(/\s/g,"").toUpperCase();
    const currency = /\$|USD/.test(raw) ? "USD" : /CDF|FC/.test(raw) || !raw ? "CDF" : "";
    const amount = raw.replace(/USD|CDF|FC|\$/g,"").replace(",",".") || "0";
    const landlord = /\bbailleur\b/i.test(note);
    return {office, code, name, qty: /^\d+$/.test(quantity) ? Number(quantity) : 0,
      state, date, amount, currency, note, line: Number(line) || i+2, landlord};
  });
}
export function assetImportProblem(row: ImportAssetRow, account: string) {
  if (row.landlord) return "Suivi bailleur, hors registre";
  if (row.code.length<2 || row.code.length>60) return "Code d’inventaire à renseigner";
  if (row.name.length<2 || row.name.length>180 || !row.office || row.office.length>160) return "Désignation ou bureau invalide";
  if (!row.qty || row.qty>100000) return "Quantité invalide";
  const d = new Date(row.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==row.date) return "Date invalide";
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(row.amount) || !["USD","CDF"].includes(row.currency)) return "Montant ou devise à vérifier";
  if (!account) return "Compte à choisir";
  return "";
}

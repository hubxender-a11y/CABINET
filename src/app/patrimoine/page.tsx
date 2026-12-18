"use client";

import { getSessionToken } from "@/lib/session";

import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import Image from "next/image";
import { buildCtrsAssetCode, usesCtrsAssetCode } from "@/lib/ctrs-asset-code";
import { useAssetIntake, type AssetIntakeRow, officeKey as intakeOfficeKey } from "@/components/fixed-asset-intake";
import {
  Archive,
  BadgeCheck,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock3,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Trash2,
  Wrench,
} from "lucide-react";
import { printOfficeAssets, officeAssetsForPrint, previewCtrsAssetUnitCodes, assetPhysicalConditions, physicalConditionLabel, inventoryUsdValue, shortInventoryObservation, inventorySurface, inventoryPrintObservation, inventoryLocalNumber, inventoryPrintTitle, inventoryAcquisitionYear, inventoryPrintColumns, inventoryOneLineSize, inventoryConditionTotals, inventoryConditionCode, inventoryVisaLabels, inventoryLocalResponsible, type InventoryVisaNames, type OfficePrintVariant } from "@/lib/fixed-asset-office-print";
import { assetOfficeKey, groupAssetOffices } from "@/lib/fixed-asset-offices";
import { apiRequest, apiRequestBlob } from "@/lib/api";
import { useKinshasaDate } from "@/lib/use-kinshasa-date";
import { companyDisplayName, useCompanyProfile } from "@/components/company-profile";
import { DocumentFooter, DocumentLetterhead } from "@/components/document-letterhead";
import {
  findAssetCategoryPath,
  FIXED_ASSET_CATEGORY_TREE,
  formatAssetCategory,
  listAssetCategoryAccounts,
  listAssetCategoryChoices,
  listAssetCategoryOptions,
} from "@/lib/fixed-asset-categories";

type MovementType =
  | "ASSIGNMENT" | "TRANSFER" | "MAINTENANCE" | "RETURN" | "DISPOSAL"
  | "QUANTITY_INCREASE" | "QUANTITY_DECREASE";

type AssetMovement = {
  id: string;
  movementType: string;
  movementDate: string;
  fromAssignee: string | null;
  toAssignee: string | null;
  fromLocation: string | null;
  toLocation: string | null;
  description: string | null;
  quantityDelta?: number | null;
};

type FixedAsset = {
  id: string;
  assetNumber: string;
  registryNumber?: number | null;
  name: string;
  category: string;
  serialNumber: string | null;
  acquiredAt: string;
  acquisitionYearOnly?: boolean | null;
  inServiceAt: string;
  acquisitionCost: string;
  residualValue: string;
  usefulLifeMonths: number;
  originalQuantity: number;
  quantity: number;
  currency: string;
  status: string;
  assignedTo: string | null;
  location: string | null;
  notes: string | null;
  locationCode?: string | null;
  physicalCondition?: string | null;
  hasPhoto?: boolean;
  accumulatedDepreciation: string;
  netBookValue: string;
  movements: AssetMovement[];
};

type PeriodReport = {
  period: string;
  through: string;
  total: number;
  active: number;
  maintenance: number;
  disposed: number;
  movementCount: number;
  movements: Array<{
    id: string;
    assetNumber: string;
    assetName: string;
    type: string;
    date: string;
    description: string | null;
  }>;
  totals: Record<string, { acquisitionCost: string; netBookValue: string }>;
  assets: Array<{
    id: string;
    assetNumber: string;
    name: string;
    category: string;
    acquiredAt: string;
    acquisitionYearOnly?: boolean | null;
    inServiceAt: string;
    usefulLifeMonths: number;
    originalQuantity: number;
    quantity: number;
    currency: string;
    status: string;
    assignedTo: string | null;
    location: string | null;
    netBookValue: string;
  }>;
};

type PhysicalCondition = "TB" | "B" | "MR" | "MD";
type InventoryItemDraft = {
  quantity: string;
  condition: PhysicalCondition | "";
  location: string;
  observation: string;
};
type FixedAssetInventoryItem = {
  assetId: string;
  assetNumber: string;
  name: string;
  category: string;
  serialNumber: string | null;
  quantity: number;
  acquiredAt: string | null;
  acquisitionYear: number;
  condition: PhysicalCondition;
  conditionLabel: string;
  value: string;
  currency: string;
  assignedTo: string | null;
  location: string;
  locationCode?: string | null;
  observation: string;
};
type FixedAssetInventory = {
  id: string;
  year: number;
  inventoryDate: string;
  site: string;
  note: string | null;
  itemCount: number;
  items: FixedAssetInventoryItem[];
  createdByName: string;
  createdAt: string;
};

const physicalConditionOptions: { value: PhysicalCondition; label: string }[] = [
  { value: "TB", label: "TB · Très bon" },
  { value: "B", label: "B · Bon" },
  { value: "MR", label: "MR · À réparer" },
  { value: "MD", label: "MD · À déclasser" },
];

const movementOptions: { value: MovementType; label: string }[] = [
  { value: "ASSIGNMENT", label: "Affectation à un membre" },
  { value: "TRANSFER", label: "Transfert de local" },
  { value: "MAINTENANCE", label: "Mise en maintenance" },
  { value: "RETURN", label: "Retour en service" },
  { value: "DISPOSAL", label: "Sortie du patrimoine" },
  { value: "QUANTITY_INCREASE", label: "Augmentation de quantité" },
  { value: "QUANTITY_DECREASE", label: "Diminution de quantité" },
];

type PatrimoineTab = "register" | "new" | "reports" | "inventories";

function subscribeToLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function requestedInventoryFromLocation() {
  const requested = new URLSearchParams(window.location.search).get("inventaire") ?? "";
  return /^[0-9a-f-]{36}$/i.test(requested) ? requested : "";
}

function requestedPeriodFromLocation() {
  return new URLSearchParams(window.location.search).get("period") ?? "";
}

function formatAmount(value: string | number, currency: string) {
  if (currency !== "USD") return "Non renseigné en USD";
  return new Intl.NumberFormat("fr-CD", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function inventoryEligibleBy(asset: FixedAsset, cutoff: string) {
  if (!asset.acquisitionYearOnly) return asset.acquiredAt.slice(0, 10) <= cutoff;
  if (!cutoff) return false;
  const year = asset.acquiredAt.slice(0, 4);
  return year < cutoff.slice(0,4) || (year === cutoff.slice(0,4) && (asset.inServiceAt.slice(0,10) <= cutoff || cutoff.endsWith("-12-31")));
}

function formatAcquiredAt(asset: { acquiredAt: string; acquisitionYearOnly?: boolean | null }) {
  return asset.acquisitionYearOnly ? inventoryAcquisitionYear(asset.acquiredAt) : formatDate(asset.acquiredAt);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-CD", { dateStyle: "medium" }).format(
    new Date(value),
  );
}

function usefulLifeProgress(inServiceAt: string, usefulLifeMonths: number, through: string) {
  const start = new Date(inServiceAt);
  const end = new Date(through);
  let usedMonths = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  if (end.getUTCDate() < start.getUTCDate()) usedMonths -= 1;
  usedMonths = Math.max(0, usedMonths);
  const percentUsed = Math.min(100, Math.round((usedMonths / usefulLifeMonths) * 100));
  return { usedMonths, remainingMonths: Math.max(0, usefulLifeMonths - usedMonths), percentUsed, percentRemaining: 100 - percentUsed };
}

function statusLabel(status: string) {
  return status === "ACTIVE"
    ? "En service"
    : status === "MAINTENANCE"
      ? "En maintenance"
      : "Sorti du patrimoine";
}

function movementTypeLabel(type: string) {
  const labels: Record<string, string> = {
    ACQUISITION: "Acquisition",
    ASSIGNMENT: "Affectation",
    TRANSFER: "Transfert",
    MAINTENANCE: "Maintenance",
    RETURN: "Retour en service",
    DISPOSAL: "Sortie du patrimoine",
    QUANTITY_INCREASE: "Augmentation de quantité",
    QUANTITY_DECREASE: "Diminution de quantité",
  };
  return labels[type] ?? type;
}

function EditAssetCategory({ initialCategory, onCategoryChange }: { initialCategory: string; onCategoryChange: (category: string) => void }) {
  const original = findAssetCategoryPath(initialCategory);
  const [familyCode, setFamilyCode] = useState(original?.family.code ?? "");
  const [groupCode, setGroupCode] = useState(original?.group.code ?? "");
  const [category, setSelectedCategory] = useState(initialCategory);
  function setCategory(value: string) { setSelectedCategory(value); onCategoryChange(value); }
  const family = FIXED_ASSET_CATEGORY_TREE.find((node) => node.code === familyCode);
  const group = family?.children?.find((node) => node.code === groupCode);
  const accounts = group ? listAssetCategoryAccounts(group) : [];
  const keepOriginal = category === initialCategory && !accounts.some((node) => listAssetCategoryOptions(node).some((option) => option.value === initialCategory));
  const classes = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50";
  return (
    <fieldset className="space-y-3 rounded-xl border border-blue-100 p-4 sm:col-span-2">
      <legend className="px-1 text-sm font-semibold text-slate-800">Catégorisation</legend>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium text-slate-700">Famille
          <select className={classes} value={familyCode} onChange={(event) => {
            const value = event.target.value;
            setFamilyCode(value); setGroupCode(""); setCategory(!value && !original ? initialCategory : "");
          }}>
            <option value="">{original ? "Choisir une famille" : "Ancienne catégorie (conserver)"}</option>
            {FIXED_ASSET_CATEGORY_TREE.map((node) => <option key={node.code} value={node.code}>{node.code} · {node.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700">Sous-catégorie
          <select className={classes} value={groupCode} disabled={!family} onChange={(event) => {
            const value = event.target.value;
            const node = family?.children?.find((candidate) => candidate.code === value);
            setGroupCode(value);
            setCategory(node && !node.children?.length && listAssetCategoryOptions(node).length === 1 ? formatAssetCategory(node) : "");
          }}>
            <option value="">Choisir une sous-catégorie</option>
            {family?.children?.map((node) => <option key={node.code} value={node.code}>{node.code} · {node.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700">Compte et type de bien
          <select className={classes} name="category" value={category} required onChange={(event) => setCategory(event.target.value)}>
            {keepOriginal && <option value={initialCategory}>{initialCategory}</option>}
            <option value="">Choisir le compte ou le type</option>
            {accounts.map((node) => {
              const options = listAssetCategoryOptions(node);
              return options.length > 1
                ? <optgroup key={node.code} label={formatAssetCategory(node)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>
                : <option key={node.code} value={options[0].value}>{options[0].label}</option>;
            })}
          </select>
        </label>
      </div>
    </fieldset>
  );
}

export default function PatrimoinePage() {
  const today = useKinshasaDate() ?? "";
  const requestedInventory = useSyncExternalStore(subscribeToLocation, requestedInventoryFromLocation, () => "");
  const requestedPeriod = useSyncExternalStore(subscribeToLocation, requestedPeriodFromLocation, () => "");
  const defaultPeriod = requestedPeriod && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedPeriod) && requestedPeriod <= today.slice(0, 7)
    ? requestedPeriod
    : today.slice(0, 7);
  const { profile: printCompany } = useCompanyProfile();
  const automaticAssetCode = usesCtrsAssetCode(printCompany);
  const printCompanyId = printCompany?.id;
  const [officeSignatories, setOfficeSignatories] = useState<{ companyId: string; names: InventoryVisaNames } | null>(null);
  useEffect(() => {
    if (!automaticAssetCode || !printCompanyId) return;
    let cancelled = false;
    const token = getSessionToken();
    if (!token) return;
    void fetch("/api/patrimoine/office-print-signatories", { headers: { Authorization: "Bearer " + token } }).then(async (response) => {
      if (!response.ok) return;
      const profile: { companyId: string; names: InventoryVisaNames } = await response.json();
      if (!cancelled && profile.companyId === printCompanyId && getSessionToken() === token) setOfficeSignatories(profile);
    }).catch(() => { /* Keep names blank if the protected endpoint is unavailable. */ });
    return () => { cancelled = true; };
  }, [automaticAssetCode, printCompanyId]);
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [officeDirectory, setOfficeDirectory] = useState<{ companyId: string; names: Map<string, string | null> } | null>(null);
  const [savingOfficeName, setSavingOfficeName] = useState(false);
  const loadOfficeResponsibles = useCallback(async (signal?: AbortSignal) => {
    if (!automaticAssetCode || !printCompanyId) return;
    const token = getSessionToken();
    try {
      const rows = await apiRequest<{ officeKey: string; name: string | null }[]>("/fixed-assets/office-responsibles", { signal });
      if (!signal?.aborted && token === getSessionToken()) {
        setOfficeDirectory({ companyId: printCompanyId, names: new Map(rows.map(({ officeKey, name }) => [officeKey, name])) });
      }
    } catch { /* Keep existing print behavior until the office directory is available. */ }
  }, [automaticAssetCode, printCompanyId]);
  useEffect(() => {
    const request = new AbortController();
    void loadOfficeResponsibles(request.signal);
    return () => request.abort();
  }, [loadOfficeResponsibles]);
  const sharedOfficeNames = officeDirectory?.companyId === printCompanyId ? officeDirectory?.names : undefined;
  function officeResponsible(key: string, directory = sharedOfficeNames) {
    if (!key) return undefined;
    if (directory?.has(key)) return directory.get(key)?.trim() || undefined;
    return inventoryLocalResponsible(assets.filter(asset => asset.status !== "DISPOSED" && assetOfficeKey(asset.location) === key));
  }
  async function saveLocalResponsible(event: FormEvent<HTMLFormElement>, office: string) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("officeResponsible") ?? "").trim();
    if (!sharedOfficeNames || !printCompanyId) return;
    const token = getSessionToken();
    setSavingOfficeName(true);
    setError("");
    try {
      const result = await apiRequest<{ officeKey: string; name: string | null }>("/fixed-assets/office-responsibles", { method: "PATCH", body: JSON.stringify({ office, name }) });
      if (token === getSessionToken()) {
        setOfficeDirectory(current => current?.companyId === printCompanyId ? { companyId: printCompanyId, names: new Map([...current.names, [result.officeKey, result.name]]) } : current);
        setMessage("Responsable du local enregistré.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Impossible d’enregistrer le responsable du local.");
    } finally {
      setSavingOfficeName(false);
    }
  }
  const [assetSearch, setAssetSearch] = useState("");
  const [assetStatus, setAssetStatus] = useState("");
  const [assetCategoryFamily, setAssetCategoryFamily] = useState("");
  const [assetCategoryFilter, setAssetCategoryFilter] = useState("");
  const [officeView, setOfficeView] = useState<{ mode: "offices" } | { mode: "office"; key: string; label: string }>({ mode: "offices" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [userId, setUserId] = useState("");
  const [activeTab, setActiveTab] = useState<PatrimoineTab>("register");
  useEffect(() => {
    if (requestedInventory) void Promise.resolve().then(() => setActiveTab("inventories"));
  }, [requestedInventory]);
  const [movementAsset, setMovementAsset] = useState<FixedAsset | null>(null);
  const [editingAsset, setEditingAsset] = useState<FixedAsset | null>(null);
  const [editCodeInputs, setEditCodeInputs] = useState({ local: "", category: "", quantity: "" });
  function openAssetEdit(asset: FixedAsset) {
    setEditCodeInputs({ local: asset.locationCode ?? "", category: asset.category, quantity: String(asset.quantity) });
    setEditingAsset(asset);
  }
  const editCode = automaticAssetCode && editingAsset
    ? buildCtrsAssetCode(editCodeInputs.local, editCodeInputs.category, Number(editCodeInputs.quantity))
    : undefined;
  const [detailsAsset, setDetailsAsset] = useState<FixedAsset | null>(null);
  const [detailPhoto, setDetailPhoto] = useState<{ assetId: string; url: string } | null>(null);
  const [movementType, setMovementType] = useState<MovementType>("ASSIGNMENT");
  const [activeAssetActions, setActiveAssetActions] = useState("");
  const [expandedAssetId, setExpandedAssetId] = useState("");
  const [assetNumber, setAssetNumber] = useState("");
  const [newLocationCode, setNewLocationCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [categoryFamily, setCategoryFamily] = useState("");
  const [categoryGroup, setCategoryGroup] = useState("");
  const [acquisitionYear, setAcquisitionYear] = useState("");
  const [inServiceAt, setInServiceAt] = useState("");
  const [acquisitionCost, setAcquisitionCost] = useState("0");
  const [residualValue, setResidualValue] = useState("0");
  const [usefulLifeMonths, setUsefulLifeMonths] = useState("60");
  const [assetQuantity, setAssetQuantity] = useState("1");
  const [assignedTo, setAssignedTo] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [movementDescription, setMovementDescription] = useState("");
  const [movementDate, setMovementDate] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reportPeriodOverride, setReportPeriodOverride] = useState<string | null>(null);
  const reportPeriod = reportPeriodOverride ?? defaultPeriod;
  const [periodReport, setPeriodReport] = useState<PeriodReport | null>(null);
  const [periodNote, setPeriodNote] = useState("");
  const [loadedReportPeriod, setLoadedReportPeriod] = useState("");
  const periodLoading = Boolean(reportPeriod && loadedReportPeriod !== reportPeriod);
  const [sendingPeriodReport, setSendingPeriodReport] = useState(false);
  const [periodError, setPeriodError] = useState("");
  const [periodMessage, setPeriodMessage] = useState("");
  const [inventories, setInventories] = useState<FixedAssetInventory[]>([]);
  const [inventoriesLoading, setInventoriesLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [inventorySaving, setInventorySaving] = useState(false);
  const [inventoryYear, setInventoryYear] = useState("");
  const [inventoryDate, setInventoryDate] = useState("");
  const [inventorySite, setInventorySite] = useState("Siège social de la société");
  const [inventoryNote, setInventoryNote] = useState("");
  const [inventoryDraftItems, setInventoryDraftItems] = useState<Record<string, InventoryItemDraft>>({});
  const [selectedInventory, setSelectedInventory] = useState<FixedAssetInventory | null>(null);
  const [annualPrintInventory, setAnnualPrintInventory] = useState<FixedAssetInventory | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAssets(await apiRequest<FixedAsset[]>("/fixed-assets"));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Impossible de charger le registre du patrimoine.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInventories = useCallback(async () => {
    setInventoriesLoading(true);
    setInventoryError("");
    try {
      setInventories(await apiRequest<FixedAssetInventory[]>("/fixed-assets/inventories"));
    } catch (requestError) {
      setInventoryError(
        requestError instanceof Error
          ? requestError.message
          : "Impossible de charger les fiches annuelles.",
      );
    } finally {
      setInventoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadAssets);
  }, [loadAssets]);

  useEffect(() => {
    void Promise.resolve().then(loadInventories);
  }, [loadInventories]);

  useEffect(() => {
    if (!reportPeriod) return;
    let active = true;
    apiRequest<PeriodReport>(`/fixed-assets/report?period=${encodeURIComponent(reportPeriod)}`)
      .then((report) => { if (active) setPeriodReport(report); })
      .catch((requestError: unknown) => {
        if (active) {
          setPeriodReport(null);
          setPeriodError(requestError instanceof Error ? requestError.message : "Impossible de préparer l’état périodique.");
        }
      })
      .finally(() => { if (active) setLoadedReportPeriod(reportPeriod); });
    return () => { active = false; };
  }, [reportPeriod]);

  useEffect(() => {
    void apiRequest<{ role: string; id: string }>("/auth/me")
      .then((user) => { setUserRole(user.role); setUserId(user.id ?? ""); })
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Impossible de vérifier les accès du compte.",
        );
      });
  }, []);

  useEffect(() => {
    if (!detailsAsset?.hasPhoto) return;
    let active = true;
    let objectUrl = "";
    void apiRequestBlob(`/fixed-assets/${detailsAsset.id}/photo`)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setDetailPhoto({ assetId: detailsAsset.id, url: objectUrl });
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => { if (active) setDetailPhoto(null); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [detailsAsset]);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const photo = formData.get("assetPhoto");
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const generatedOrManualCode = automaticAssetCode ? automaticCodePreview : assetNumber.trim();
      if (!generatedOrManualCode) throw new Error("Vérifiez le numéro du local, le compte et la quantité pour générer le code du bien.");
      const payload: Record<string, string | number> = {
        assetNumber: generatedOrManualCode,
        name: name.trim(),
        category: category.trim(),
        acquisitionYear: Number(acquisitionYear),
        inServiceAt,
        acquisitionCost: acquisitionCost.trim() || "0",
        residualValue: residualValue.trim() || "0",
        usefulLifeMonths: Number(usefulLifeMonths),
        quantity: Number(assetQuantity),
        currency: "USD",
        ...(assignedTo.trim()
          ? automaticAssetCode ? (sharedOfficeNames ? { officeResponsibleName: assignedTo.trim() } : {}) : { assignedTo: assignedTo.trim() }
          : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
        ...(String(formData.get("locationCode") ?? "").trim() ? { locationCode: String(formData.get("locationCode")).trim() } : {}),
        ...(formData.get("physicalCondition") ? { physicalCondition: String(formData.get("physicalCondition")) } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };
      if (photo instanceof File && photo.size > 0) {
        if (photo.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png"].includes(photo.type)) throw new Error("Choisissez une photo JPG ou PNG de 2 Mo maximum.");
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => { const dataUrl = String(reader.result ?? ""); const separator = dataUrl.indexOf(","); if (separator < 0) reject(new Error("Impossible de lire cette photo.")); else resolve(dataUrl.slice(separator + 1)); };
          reader.onerror = () => reject(new Error("Impossible de lire cette photo."));
          reader.readAsDataURL(photo);
        });
        payload.photoBase64 = base64;
        payload.photoMimeType = photo.type;
      }
      const created = await apiRequest<Pick<FixedAsset, "assetNumber" | "registryNumber" | "location">>("/fixed-assets", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAssetNumber("");
      setNewLocationCode("");
      setName("");
      setCategory("");
      setCategoryFamily("");
      setCategoryGroup("");
      setAcquisitionCost("0");
      setResidualValue("0");
      setUsefulLifeMonths("60");
      setAssetQuantity("1");
      setAssetSearch(created.registryNumber == null ? created.assetNumber : `#${created.registryNumber}`);
      setAssetCategoryFamily("");
      setAssetCategoryFilter("");
      setAssetStatus("");
      setExpandedAssetId("");
      setOfficeView({ mode: "office", key: assetOfficeKey(created.location), label: created.location?.trim() || "Local non renseigné" });
      setAssignedTo("");
      setLocation("");
      setNotes("");
      setActiveTab("register");
      setMessage(created.registryNumber == null ? "Le bien a été ajouté au registre patrimonial." : `Bien n° ${created.registryNumber} ajouté au registre.`);
      await Promise.all([loadAssets(), loadOfficeResponsibles()]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Impossible d’enregistrer ce bien.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveAssetEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAsset) return;
    setSaving(true); setError(""); setMessage("");
    const formData = new FormData(event.currentTarget);
    const photo = formData.get("photo");
    const removePhoto = formData.get("removePhoto") === "on";
    const updatedQuantity = formData.has("quantity") ? Number(formData.get("quantity")) : editingAsset.quantity;
    const selectedCategory = String(formData.get("category") ?? "").trim();
    const editedAcquisitionCost = String(formData.get("acquisitionCost") ?? "").trim();
    const editedResidualValue = String(formData.get("residualValue") ?? "").trim();
    const historicCurrency = editingAsset.currency !== "USD";
    const enterUsd = historicCurrency && editedAcquisitionCost !== "";
    if (historicCurrency && !enterUsd && editedResidualValue !== "") {
      setSaving(false);
      setError("Saisissez aussi le coût d’acquisition en USD.");
      return;
    }
    if (enterUsd && Number(editingAsset.residualValue) > 0 && editedResidualValue === "") {
      setSaving(false);
      setError("Saisissez la valeur résiduelle en USD ou 0 si elle ne s’applique pas.");
      return;
    }
    const localCode = String(formData.get("locationCode") ?? "").trim();
    const updatedCode = automaticAssetCode
      ? buildCtrsAssetCode(localCode, selectedCategory, updatedQuantity) ?? editingAsset.assetNumber
      : String(formData.get("assetNumber") ?? "").trim();
    try {
      const payload: Record<string, string | number | boolean | null> = {
        assetNumber: updatedCode,
        name: String(formData.get("name") ?? "").trim(),
        category: selectedCategory,
        ...((automaticAssetCode || updatedQuantity !== editingAsset.quantity) && editingAsset.status !== "DISPOSED" ? { quantity: updatedQuantity, expectedQuantity: editingAsset.quantity } : {}),
        ...(formData.has("serialNumber") ? { serialNumber: String(formData.get("serialNumber") ?? "").trim() } : {}),
        acquisitionYear: Number(formData.get("acquisitionYear")),
        inServiceAt: String(formData.get("inServiceAt") ?? ""),
        ...(enterUsd ? { acquisitionCost: editedAcquisitionCost, residualValue: editedResidualValue || "0", currency: "USD" } :
          editedAcquisitionCost !== "" && editedAcquisitionCost !== String(editingAsset.acquisitionCost) ? { acquisitionCost: editedAcquisitionCost } : {}),
        ...(!historicCurrency && editedResidualValue !== "" && editedResidualValue !== String(editingAsset.residualValue) ? { residualValue: editedResidualValue } : {}),
        usefulLifeMonths: Number(formData.get("usefulLifeMonths")),
        ...(automaticAssetCode
          ? (sharedOfficeNames && String(formData.get("officeResponsibleName") ?? "").trim() ? { officeResponsibleName: String(formData.get("officeResponsibleName")).trim() } : {})
          : { assignedTo: String(formData.get("assignedTo") ?? "").trim() }),
        location: String(formData.get("location") ?? "").trim(),
        locationCode: localCode || null,
        physicalCondition: String(formData.get("physicalCondition") ?? "") || null,
        notes: String(formData.get("notes") ?? "").trim(),
        ...(removePhoto ? { removePhoto: true } : {}),
      };
      if (photo instanceof File && photo.size > 0) {
        if (photo.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png"].includes(photo.type)) throw new Error("Choisissez une photo JPG ou PNG de 2 Mo maximum.");
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => { const dataUrl = String(reader.result ?? ""); const separator = dataUrl.indexOf(","); if (separator < 0) reject(new Error("Impossible de lire cette photo.")); else resolve(dataUrl.slice(separator + 1)); };
          reader.onerror = () => reject(new Error("Impossible de lire cette photo.")); reader.readAsDataURL(photo);
        });
        payload.photoBase64 = base64; payload.photoMimeType = photo.type; delete payload.removePhoto;
      }
      await apiRequest(`/fixed-assets/${editingAsset.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      setEditingAsset(null); setMessage("La fiche du bien a été mise à jour."); await Promise.all([loadAssets(), loadOfficeResponsibles()]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Impossible de modifier ce bien.");
    } finally { setSaving(false); }
  }

  async function deleteAsset(asset: FixedAsset) {
    if (!window.confirm(`Supprimer le bien ${asset.assetNumber} · ${asset.name} ? Cette action sera inscrite au journal d’audit. Les biens avec mouvements ou inventaire clôturé ne peuvent pas être supprimés.`)) return;
    setError(""); setMessage("");
    try {
      await apiRequest(`/fixed-assets/${asset.id}`, { method: "DELETE" });
      setMessage("Le bien a été supprimé du registre."); await loadAssets();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Impossible de supprimer ce bien.");
    }
  }

  async function saveMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!movementAsset) return;
    setSaving(true);
    setError("");
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const assignee = String(formData.get("assignedTo") ?? "").trim();
    const destination = String(formData.get("location") ?? "").trim();
    const description = movementDescription.trim();
    const quantity = Number(formData.get("quantity"));
    try {
      await apiRequest(`/fixed-assets/${movementAsset.id}/movements`, {
        method: "POST",
        body: JSON.stringify({
          movementType,
          movementDate,
          ...(movementType === "ASSIGNMENT" ? { assignedTo: assignee } : {}),
          ...(movementType === "TRANSFER" ? { location: destination } : {}),
          ...(["QUANTITY_INCREASE", "QUANTITY_DECREASE"].includes(movementType) ? { quantity } : {}),
          ...(description ? { description } : {}),
        }),
      });
      setMovementAsset(null);
      setMovementDescription("");
      setMessage("Le mouvement du bien a été enregistré.");
      await loadAssets();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Impossible d’enregistrer ce mouvement.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function sendPeriodReport() {
    if (!periodReport || !periodNote.trim()) return;
    setSendingPeriodReport(true);
    setPeriodError("");
    setPeriodMessage("");
    try {
      await apiRequest("/fixed-assets/report/send", {
        method: "POST",
        body: JSON.stringify({ period: reportPeriod, note: periodNote.trim() }),
      });
      setPeriodMessage("L’état périodique et votre note ont été transmis à l’Associé-Gérant.");
    } catch (requestError) {
      setPeriodError(requestError instanceof Error ? requestError.message : "La transmission de l’état a échoué.");
    } finally {
      setSendingPeriodReport(false);
    }
  }

  function printPeriodReport() {
    document.body.classList.add("print-asset-period-report");
    const cleanUp = () => document.body.classList.remove("print-asset-period-report");
    window.addEventListener("afterprint", cleanUp, { once: true });
    window.print();
    window.setTimeout(cleanUp, 5000);
  }

  function makeDraftInventory(): FixedAssetInventory | null {
    const dateForInventory = inventoryDate || today;
    const year = Number(inventoryYear || dateForInventory.slice(0, 4));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      setInventoryError("Saisissez une année d’inventaire valide.");
      return null;
    }
    if (!dateForInventory || dateForInventory.slice(0, 4) !== String(year)) {
      setInventoryError("La date de comptage doit appartenir à l’année choisie.");
      return null;
    }
    if (!inventorySite.trim()) {
      setInventoryError("Indiquez le site où l’inventaire a été effectué.");
      return null;
    }
    const countedAssets = assets.filter(
      (asset) => inventoryEligibleBy(asset, dateForInventory),
    );
    if (!countedAssets.length) {
      setInventoryError("Aucune immobilisation n’est enregistrée à cette date.");
      return null;
    }
    const missingCondition = countedAssets.find(
      (asset) => !inventoryDraftItems[asset.id]?.condition,
    );
    if (missingCondition) {
      setInventoryError(`Renseignez l’état physique de « ${missingCondition.name} » avant de continuer.`);
      return null;
    }
    const invalidQuantity = countedAssets.find((asset) => {
      const quantity = Number(inventoryDraftItems[asset.id]?.quantity);
      return !Number.isInteger(quantity) || quantity < 1 || quantity > 9999;
    });
    if (invalidQuantity) {
      setInventoryError(`Vérifiez la quantité de « ${invalidQuantity.name} » (nombre entier de 1 à 9 999).`);
      return null;
    }

    const conditionLabels: Record<PhysicalCondition, string> = {
      TB: "Très bon",
      B: "Bon",
      MR: "Mauvais · à réparer",
      MD: "Mauvais · à déclasser",
    };
    return {
      id: "draft",
      year,
      inventoryDate: `${dateForInventory}T00:00:00.000Z`,
      site: inventorySite.trim(),
      note: inventoryNote.trim() || null,
      itemCount: countedAssets.length,
      createdByName: "Aperçu avant clôture",
      createdAt: `${dateForInventory}T00:00:00.000Z`,
      items: countedAssets.map((asset) => {
        const item = inventoryDraftItems[asset.id];
        return {
          assetId: asset.id,
          assetNumber: asset.assetNumber,
          name: asset.name,
          category: asset.category,
          serialNumber: asset.serialNumber,
          quantity: Number(item.quantity),
          acquiredAt: asset.acquisitionYearOnly ? null : asset.acquiredAt,
          acquisitionYear: new Date(asset.acquiredAt).getUTCFullYear(),
          condition: item.condition as PhysicalCondition,
          conditionLabel: conditionLabels[item.condition as PhysicalCondition],
          value: asset.acquisitionCost,
          currency: asset.currency,
          assignedTo: asset.assignedTo,
          location: item.location.trim() || "Local à préciser",
          locationCode: !item.location.trim() || assetOfficeKey(item.location) === assetOfficeKey(asset.location) ? asset.locationCode : null,
          observation: item.observation.trim(),
        };
      }),
    };
  }

  function printAnnualInventory(inventory: FixedAssetInventory) {
    if (inventory.id !== "draft") setSelectedInventory(inventory);
    setAnnualPrintInventory(inventory);
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        document.body.classList.add("print-asset-annual-inventory-mode");
        const cleanUp = () => document.body.classList.remove("print-asset-annual-inventory-mode");
        window.addEventListener("afterprint", cleanUp, { once: true });
        window.print();
        window.setTimeout(cleanUp, 5000);
      }),
    );
  }

  function previewAnnualInventory() {
    setInventoryError("");
    const draft = makeDraftInventory();
    if (draft) printAnnualInventory(draft);
  }

  async function closeAnnualInventory() {
    setInventoryError("");
    const draft = makeDraftInventory();
    if (!draft) return;
    if (inventories.some((inventory) => inventory.year === draft.year)) {
      setInventoryError(`L’inventaire ${draft.year} est déjà clôturé. Consultez sa fiche dans Archivage.`);
      return;
    }
    if (!window.confirm(`Clôturer la fiche d’inventaire des immobilisations ${draft.year} ? Le relevé sera archivé en lecture seule et ne pourra pas être remplacé pour cette année.`)) return;

    setInventorySaving(true);
    try {
      const closed = await apiRequest<FixedAssetInventory>("/fixed-assets/inventories", {
        method: "POST",
        body: JSON.stringify({
          year: draft.year,
          inventoryDate: inventoryDate || today,
          site: draft.site,
          note: draft.note,
          items: draft.items.map((item) => ({
            assetId: item.assetId,
            quantity: item.quantity,
            condition: item.condition,
            location: item.location,
            observation: item.observation,
          })),
        }),
      });
      setInventories((current) => [closed, ...current.filter((item) => item.id !== closed.id)].sort((a, b) => b.year - a.year));
      setSelectedInventory(closed);
      setMessage(`La fiche d’inventaire ${closed.year} est clôturée et disponible dans Archivage.`);
    } catch (requestError) {
      setInventoryError(requestError instanceof Error ? requestError.message : "Impossible d’enregistrer la clôture annuelle.");
    } finally {
      setInventorySaving(false);
    }
  }

  function updateInventoryDraftItem(assetId: string, field: keyof InventoryItemDraft, value: string) {
    const asset = assets.find((item) => item.id === assetId);
    setInventoryDraftItems((current) => {
      const draft = current[assetId] ?? {
        quantity: String(asset?.quantity ?? 1),
        condition: "" as const,
        location: asset?.location ?? "",
        observation: asset?.notes ?? "",
      };
      return { ...current, [assetId]: { ...draft, [field]: value } };
    });
  }

  const activeCount = assets.filter(
    (asset) => asset.status === "ACTIVE",
  ).length;
  const maintenanceCount = assets.filter(
    (asset) => asset.status === "MAINTENANCE",
  ).length;
  const disposedCount = assets.filter(
    (asset) => asset.status === "DISPOSED",
  ).length;
  const search = assetSearch.trim().toLocaleLowerCase("fr");
  const categoryFamilyNode = FIXED_ASSET_CATEGORY_TREE.find((family) => family.code === categoryFamily);
  const categoryGroupNode = categoryFamilyNode?.children?.find((group) => group.code === categoryGroup);
  const categoryPath = findAssetCategoryPath(category);
  const automaticCodePreview = automaticAssetCode && categoryPath
    ? buildCtrsAssetCode(newLocationCode, categoryPath.item.code, Number(assetQuantity))
    : undefined;
  const categoryChoices = listAssetCategoryChoices();
  const filterCategoryChoices = assetCategoryFamily && assetCategoryFamily !== "legacy"
    ? categoryChoices.filter((choice) => choice.familyCode === assetCategoryFamily)
    : categoryChoices;
  const knownLegacyCategories = [...new Set(
    assets.map((asset) => asset.category).filter((value) => !findAssetCategoryPath(value)),
  )].sort((left, right) => left.localeCompare(right, "fr"));
  const visibleAssets = assets.filter((asset) =>
    (!assetStatus || asset.status === assetStatus) &&
    (!assetCategoryFamily || (assetCategoryFamily === "legacy"
      ? !findAssetCategoryPath(asset.category)
      : findAssetCategoryPath(asset.category)?.family.code === assetCategoryFamily)) &&
    (!assetCategoryFilter || asset.category === assetCategoryFilter) &&
    (/^#\d+$/.test(search)
      ? String(asset.registryNumber ?? "") === search.slice(1)
      : [asset.assetNumber, asset.registryNumber, asset.name, asset.category, asset.serialNumber, asset.assignedTo, asset.location]
        .join(" ").toLocaleLowerCase("fr").includes(search)),
  );
  const [landlordView, setLandlordView] = useState(false);
  const intakeCompany = printCompany?.id && /^cabinet transparency$/i.test(companyDisplayName(printCompany).trim()) && ["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER"].includes(userRole) ? printCompany.id : "";
  const {pending, landlord, removeDraft, error: intakeError} = useAssetIntake(intakeCompany, assets);
  const showLandlord = landlordView && landlord.length > 0;
  const hiddenKey = intakeCompany && userId ? "patrimoine:releve:masques:v1:" + JSON.stringify([intakeCompany,userId]) : "";
  const [hiddenDraftState, setHiddenDraftState] = useState<{key:string; codes:string[]}>({key:"",codes:[]});
  const [showHiddenDrafts, setShowHiddenDrafts] = useState(false);
  const [draftVisibilityMessage, setDraftVisibilityMessage] = useState("");
  const [removingDraftCode, setRemovingDraftCode] = useState("");
  useEffect(() => {
    setShowHiddenDrafts(false);
    setDraftVisibilityMessage("");
    if(!hiddenKey) return;
    const read = () => {
      try {
        const value: unknown = JSON.parse(window.localStorage.getItem(hiddenKey) ?? "[]");
        setHiddenDraftState({key:hiddenKey,codes:Array.isArray(value) ? value.filter((code): code is string => typeof code === "string") : []});
      } catch { setHiddenDraftState({key:hiddenKey,codes:[]}); }
    };
    const sync = (event: StorageEvent) => { if(event.key === hiddenKey || event.key === null) read(); };
    read();
    window.addEventListener("storage",sync);
    return () => window.removeEventListener("storage",sync);
  },[hiddenKey]);
  const hiddenCodes = new Set(hiddenKey && hiddenDraftState.key === hiddenKey ? hiddenDraftState.codes : []);
  const hiddenDrafts = pending.filter(draft => hiddenCodes.has(draft.code));
  const permanentlyRemoveDraft = async (draft: AssetIntakeRow) => {
    if(removingDraftCode || draft.owner !== "CABINET" || !pending.some(row=>row.code===draft.code)) return;
    if(!window.confirm("Retirer définitivement « "+draft.name+" » de la liste À compléter pour tout le cabinet ? Le fichier Excel d’origine ne sera pas modifié.")) return;
    setRemovingDraftCode(draft.code);
    setDraftVisibilityMessage("");
    try {
      await removeDraft(draft.code);
      setDraftVisibilityMessage("Fiche retirée définitivement de la liste À compléter.");
    } catch(error) {
      setDraftVisibilityMessage(error instanceof Error ? error.message : "Le retrait n’a pas pu être confirmé.");
    } finally {
      setRemovingDraftCode("");
    }
  };
  const knownOffices = new Map(assets.filter(asset => asset.location).map(asset => [intakeOfficeKey(asset.location!), asset.location!]));
  const matchingDrafts = (assetStatus || assetCategoryFamily || assetCategoryFilter ? [] : showLandlord ? landlord : pending.filter(draft=>!hiddenCodes.has(draft.code)))
    .map(draft => ({...draft, location: knownOffices.get(intakeOfficeKey(draft.office)) ?? draft.office}))
    .filter(draft => [draft.name, draft.code, draft.location].join(" ").toLocaleLowerCase("fr").includes(search));
  const displayedDrafts = officeView.mode === "office" ? matchingDrafts.filter(draft => assetOfficeKey(draft.location) === officeView.key) : matchingDrafts;
  const assetOffices = groupAssetOffices([...(showLandlord ? [] : visibleAssets), ...matchingDrafts]);
  const completeDraft = (draft: AssetIntakeRow) => { setAssetNumber(draft.code); setName(draft.name); setLocation(draft.office); setCategory(""); setCategoryFamily(""); setCategoryGroup(""); setAssignedTo(""); setNotes(""); setAcquisitionYear(""); setInServiceAt(""); setAcquisitionCost("0"); setResidualValue("0"); setUsefulLifeMonths("60"); setAssetQuantity("1"); setActiveTab("new"); };
  const filtersForPrint = [assetSearch.trim() && "Recherche : " + assetSearch.trim(), assetCategoryFamily && "Famille : " + (assetCategoryFamily === "legacy" ? "Anciennes catégories" : assetCategoryFamily), assetCategoryFilter && "Catégorie : " + assetCategoryFilter, assetStatus && "Statut : " + statusLabel(assetStatus)].filter(Boolean).join(" · ");
  const displayedAssets = showLandlord ? [] : officeView.mode === "office" ? visibleAssets.filter((asset) => assetOfficeKey(asset.location) === officeView.key) : visibleAssets;
  const printAssets = officeAssetsForPrint(displayedAssets, officeView.mode === "office" ? officeView.key : undefined);
  const companyForPrint = companyDisplayName(printCompany);
  const printLogo = printCompany?.logoUrl?.trim() || (printCompany && /transparency/i.test(companyForPrint) ? "/branding/ctrs-logo.jpg" : "");
  const allOfficePrintAssets = officeAssetsForPrint(assets);
  const printCurrentList = async (variant: OfficePrintVariant = "complete") => {
    if (!today) return;
    if (!(variant === "complete" ? printAssets.length : allOfficePrintAssets.length)) return;
    // Open synchronously so the browser does not treat the preview as a popup from an async request.
    const preview = window.open("", "_blank");
    if (!preview) {
      setError("Autorisez les fenêtres contextuelles pour ouvrir l’aperçu d’impression.");
      return;
    }
    preview.opener = null;
    const token = getSessionToken();
    let printDirectory = sharedOfficeNames;
    if (automaticAssetCode && printCompanyId) {
      try {
        const directory = await apiRequest<{ officeKey: string; name: string | null }[]>("/fixed-assets/office-responsibles", { signal: AbortSignal.timeout(5000) });
        if (!token || token !== getSessionToken()) { preview.close(); return; }
        printDirectory = new Map(directory.map(({ officeKey, name }) => [assetOfficeKey(officeKey), name]));
        setOfficeDirectory({ companyId: printCompanyId, names: printDirectory });
      } catch {
        if (!token || token !== getSessionToken()) { preview.close(); return; }
        if (!printDirectory) {
          preview.close();
          setError("Impossible de charger les responsables du local. Réessayez avant d’imprimer.");
          return;
        }
      }
    }
    if (preview.closed) return;
    // Derive only the printed codes from the full register, so filtering does not renumber a row.
    const unitCodes = automaticAssetCode ? previewCtrsAssetUnitCodes(assets) : undefined;
    const allOffices = variant !== "complete";
    const singleOffice = !allOffices && officeView.mode === "office";
    const printRows = (allOffices ? allOfficePrintAssets : printAssets).map(asset => {
      const code = unitCodes?.get(asset.id);
      return code ? { ...asset, assetNumber: code } : asset;
    });
    const signatories = automaticAssetCode && officeSignatories?.companyId === printCompanyId
      ? officeSignatories?.names
      : undefined;
    if (!printOfficeAssets(singleOffice && officeView.mode === "office" ? officeView.label : "Tous les locaux", printRows, { year: today.slice(0,4), name: companyForPrint, logo: printLogo, identifiers: [printCompany?.rccm, printCompany?.nif].filter(Boolean).join(" · "), address: [printCompany?.address, printCompany?.city].filter(Boolean).join(" · "), filters: allOffices ? "" : filtersForPrint, singleOffice, variant, signatories, localResponsible: automaticAssetCode ? key => officeResponsible(key, printDirectory) : undefined }, preview)) preview.close();
  };
  const agingAssets = assets.filter((asset) => asset.status !== "DISPOSED" && usefulLifeProgress(asset.inServiceAt, asset.usefulLifeMonths, today || asset.inServiceAt).percentUsed >= 80);
  const activeValues = new Map<string, number>();
  for (const asset of assets) {
    if (asset.status === "DISPOSED" || asset.currency !== "USD") continue;
    activeValues.set(asset.currency, (activeValues.get(asset.currency) ?? 0) + Number(asset.netBookValue));
  }
  const canManageRegistry = ["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER", "ASSET_MANAGER"].includes(userRole);
  const canCloseInventory = ["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER", "PLATFORM_SUPER_ADMIN"].includes(userRole);
  const effectiveInventoryDate = inventoryDate || today;
  const effectiveInventoryYear = Number(inventoryYear || effectiveInventoryDate.slice(0, 4));
  const inventoryAlreadyClosed = inventories.some((inventory) => inventory.year === effectiveInventoryYear);
  const eligibleInventoryAssets = assets.filter((asset) => inventoryEligibleBy(asset, effectiveInventoryDate));
  const archivedSelection = requestedInventory ? inventories.find(inventory => inventory.id === requestedInventory) : null;
  const closedInventory = selectedInventory ?? archivedSelection ?? (!requestedInventory ? inventories[0] : null);

  return (
    <div className="space-y-6">
      <header className="asset-page-header">
        <div>
          <p className="asset-page-eyebrow">
            Immobilisations · biens durables
          </p>
          <h1>Patrimoine du cabinet</h1>
          <p>
            Inventoriez les biens du cabinet, leurs affectations, leur état et
            leurs mouvements. Préparez un état à la période demandée par l’Associé-Gérant.
          </p>
        </div>
        <div className="asset-page-actions">
          <button
            type="button"
            onClick={() => void loadAssets()}
            disabled={loading}
            aria-label="Actualiser le patrimoine"
            className="asset-refresh-button"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          {canManageRegistry && (
            <button
              type="button"
              onClick={() => {
                if (!acquisitionYear) setAcquisitionYear(today.slice(0, 4));
                setActiveTab("new");
              }}
              className="asset-add-button"
            >
              <Plus className="h-4 w-4" />{" "}
              Nouveau matériel
            </button>
          )}
        </div>
      </header>

      {message && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="break-words rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
        >
          {error}
        </p>
      )}

      <section className="asset-stat-grid" aria-label="Résumé du patrimoine">
        {[
          {
            label: "Biens inventoriés",
            value: assets.length,
            icon: Building2,
            tone: "is-blue",
          },
          {
            label: "En service",
            value: activeCount,
            icon: BadgeCheck,
            tone: "is-green",
          },
          {
            label: "En maintenance",
            value: maintenanceCount,
            icon: Wrench,
            tone: "is-amber",
          },
          {
            label: "Sortis du patrimoine",
            value: disposedCount,
            icon: Archive,
            tone: "is-slate",
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <article
              key={stat.label}
              className={`asset-stat-card ${stat.tone}`}
            >
              <span className="asset-stat-icon">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p>{stat.label}</p>
                <strong>{stat.value}</strong>
              </div>
            </article>
          );
        })}
      </section>

      {activeValues.size > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4" aria-label="Valeurs nettes par devise">
          <h2 className="font-semibold">Valeur nette des biens encore détenus</h2>
          <ul className="mt-2 flex flex-wrap gap-3 text-sm tabular-nums">
            {[...activeValues].map(([code, value]) => <li key={code} className="rounded-lg bg-slate-100 px-3 py-2">{formatAmount(value, code)}</li>)}
          </ul>
        </section>
      )}

      <nav className="asset-tabs print:hidden" role="tablist" aria-label="Sections du patrimoine">
        <button type="button" role="tab" id="asset-tab-register" aria-selected={activeTab === "register"} aria-controls="asset-panel-register" onClick={() => setActiveTab("register")} className={`asset-tab ${activeTab === "register" ? "is-active" : ""}`}>
          <Building2 className="h-4 w-4" /> Registre <span>{assets.length}</span>
        </button>
        <button type="button" role="tab" id="asset-tab-new" aria-selected={activeTab === "new"} aria-controls="asset-panel-new" disabled={!(canManageRegistry)} onClick={() => { if (!acquisitionYear) setAcquisitionYear(today.slice(0, 4)); if (!inServiceAt) setInServiceAt(today); setActiveTab("new"); }} className={`asset-tab ${activeTab === "new" ? "is-active" : ""}`}>
          <Plus className="h-4 w-4" /> Nouveau matériel
        </button>
        <button type="button" role="tab" id="asset-tab-reports" aria-selected={activeTab === "reports"} aria-controls="asset-panel-reports" onClick={() => setActiveTab("reports")} className={`asset-tab ${activeTab === "reports" ? "is-active" : ""}`}>
          <Printer className="h-4 w-4" /> États & impressions
        </button>
        <button type="button" role="tab" id="asset-tab-inventories" aria-selected={activeTab === "inventories"} aria-controls="asset-panel-inventories" onClick={() => { setActiveTab("inventories"); if (!inventoryDate && today) setInventoryDate(today); if (!inventoryYear && today) setInventoryYear(today.slice(0, 4)); }} className={`asset-tab ${activeTab === "inventories" ? "is-active" : ""}`}>
          <ClipboardList className="h-4 w-4" /> Fiches annuelles <span>{inventories.length}</span>
        </button>
      </nav>

      {activeTab === "inventories" && <section id="asset-panel-inventories" role="tabpanel" aria-labelledby="asset-tab-inventories" className="asset-annual-inventory">
        <div className="asset-annual-heading">
          <div><p className="asset-page-eyebrow">Inventaire physique · immobilisations</p><h2>Fiche annuelle d’inventaire</h2><p>Comptez les biens, indiquez leur état réel et leur localisation, puis clôturez la fiche de l’exercice.</p></div>
          <span className="asset-annual-badge">Clôture par exercice</span>
        </div>
        {inventoryError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{inventoryError}</p>}
        {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {!requestedInventory && <>
        <div className="asset-annual-form">
          <label>Exercice<input type="number" min="2000" max="2100" value={inventoryYear || today.slice(0, 4)} onChange={(event) => { setInventoryYear(event.target.value); setInventoryError(""); }} /></label>
          <label>Date du comptage<input type="date" value={effectiveInventoryDate} max={today || undefined} onChange={(event) => { setInventoryDate(event.target.value); setInventoryYear(event.target.value.slice(0, 4)); setInventoryError(""); }} /></label>
          <label className="asset-annual-site">Site / local inventorié<input maxLength={120} value={inventorySite} onChange={(event) => setInventorySite(event.target.value)} placeholder="Ex. Siège social · local comptabilité" /></label>
          <label className="asset-annual-note">Observation de clôture <span>(facultatif)</span><input maxLength={500} value={inventoryNote} onChange={(event) => setInventoryNote(event.target.value)} placeholder="Écarts, biens manquants ou réserves" /></label>
        </div>
        {inventoryAlreadyClosed && <p className="asset-annual-locked"><Archive className="h-4 w-4" /> L’inventaire {effectiveInventoryYear} est clôturé et conservé en lecture seule dans Archivage.</p>}
        <div className="asset-annual-table-wrap" role="region" aria-label="Tableau du comptage annuel" tabIndex={0}>
          <table className="asset-annual-table"><thead><tr><th>N°</th><th>Désignation / catégorie</th><th>Qté constatée</th><th>État physique</th><th>Localisation</th><th>Observation</th></tr></thead>
            <tbody>{eligibleInventoryAssets.map((asset, index) => {
              const draft = inventoryDraftItems[asset.id] ?? { quantity: String(asset.quantity), condition: "" as const, location: asset.location ?? "", observation: "" };
              return <tr key={asset.id}><td>{index + 1}</td><td><strong>{asset.name}</strong><small>{asset.assetNumber} · {asset.category}</small></td>
                <td><input aria-label={`Quantité constatée pour ${asset.name}`} type="number" min="1" max="9999" step="1" value={draft.quantity} disabled={inventoryAlreadyClosed} onChange={(event) => updateInventoryDraftItem(asset.id, "quantity", event.target.value)} /></td>
                <td><select aria-label={`État physique de ${asset.name}`} value={draft.condition} disabled={inventoryAlreadyClosed} onChange={(event) => updateInventoryDraftItem(asset.id, "condition", event.target.value)}><option value="">À constater</option>{physicalConditionOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></td>
                <td><input aria-label={`Localisation de ${asset.name}`} maxLength={120} value={draft.location} disabled={inventoryAlreadyClosed} onChange={(event) => updateInventoryDraftItem(asset.id, "location", event.target.value)} placeholder="Nom du local" /></td>
                <td><input aria-label={`Observation sur ${asset.name}`} maxLength={500} value={draft.observation} disabled={inventoryAlreadyClosed} onChange={(event) => updateInventoryDraftItem(asset.id, "observation", event.target.value)} placeholder="État, numéro de série…" /></td></tr>;
            })}</tbody>
          </table>
          {!eligibleInventoryAssets.length && <p className="asset-period-empty">Aucun matériel enregistré à la date de comptage.</p>}
        </div>
        <div className="asset-annual-actions">
          <span>{eligibleInventoryAssets.length} bien(s) à contrôler · la clôture fige les informations et ne peut être faite qu’une fois par exercice.</span>
          <div><button type="button" className="asset-period-secondary" disabled={!eligibleInventoryAssets.length} onClick={previewAnnualInventory}><Printer className="h-4 w-4" /> Aperçu imprimable</button>
            {canCloseInventory && <button type="button" className="asset-annual-close" disabled={!eligibleInventoryAssets.length || inventoryAlreadyClosed || inventorySaving} onClick={() => void closeAnnualInventory()}>{inventorySaving ? "Clôture…" : "Clôturer et archiver"}</button>}</div>
        </div>
        </>}
        {requestedInventory && userRole !== "ASSET_MANAGER" && <a href="/documents" className="asset-period-secondary">← Retour à Archivage</a>}
        <div className="asset-annual-register"><div className="asset-annual-register-heading"><div><p className="asset-page-eyebrow">Archives</p><h3>Inventaires clôturés</h3></div><button type="button" onClick={() => void loadInventories()} disabled={inventoriesLoading} className="asset-period-secondary"><RefreshCw className={`h-4 w-4 ${inventoriesLoading ? "animate-spin" : ""}`} /> Actualiser</button></div>
          {inventoriesLoading ? <p className="asset-period-empty">Chargement des clôtures…</p> : inventories.length ? <div className="asset-annual-record-list">{inventories.map((inventory) => <article key={inventory.id} className={closedInventory?.id === inventory.id ? "is-selected" : ""}><button type="button" onClick={() => setSelectedInventory(inventory)}><strong>Immobilisations · {inventory.year}</strong><span>{formatDate(inventory.inventoryDate)} · {inventory.site}</span><small>{inventory.itemCount} bien(s) · clôturé par {inventory.createdByName}</small></button><button type="button" aria-label={`Imprimer l’inventaire ${inventory.year}`} onClick={() => printAnnualInventory(inventory)} className="asset-annual-icon-button"><Printer className="h-4 w-4" /></button></article>)}</div> : <p className="asset-period-empty">Aucune fiche annuelle clôturée.</p>}
          {requestedInventory && !inventoriesLoading && !closedInventory && <p role="status">Inventaire introuvable dans cette entreprise.</p>}
          {closedInventory && <div className="asset-annual-selected"><div><h4>Fiche {closedInventory.year} · {closedInventory.site}</h4><p>{closedInventory.itemCount} matériel(s) · clôturé le {formatDate(closedInventory.createdAt)} par {closedInventory.createdByName}</p>{closedInventory.note && <p className="asset-annual-selected-note">{closedInventory.note}</p>}</div><button type="button" className="asset-annual-close" onClick={() => printAnnualInventory(closedInventory)}><Printer className="h-4 w-4" /> Imprimer / Enregistrer en PDF</button></div>}
          {requestedInventory && closedInventory && <div className="asset-annual-table-wrap" role="region" aria-label="Détail de l’inventaire archivé" tabIndex={0}>
            <table className="asset-annual-table"><thead><tr><th>Code du bien</th><th>Désignation de l’article</th><th>Local</th><th>Quantité</th><th>État</th><th>Année d’acquisition</th><th>Valeur (USD)</th><th>Observation</th></tr></thead><tbody>{closedInventory.items.map(item => <tr key={item.assetId}><td>{item.assetNumber}</td><td>{item.name}</td><td>{[item.locationCode,item.location].filter(Boolean).join(" · ")}</td><td>{item.quantity}</td><td>{item.conditionLabel}</td><td>{inventoryAcquisitionYear(item.acquiredAt,item.acquisitionYear)}</td><td>{inventoryUsdValue(item.value,item.currency)}</td><td>{item.observation || ""}</td></tr>)}</tbody></table>
          </div>}
        </div>
      </section>}

      {activeTab === "reports" && <section id="asset-panel-reports" role="tabpanel" aria-labelledby="asset-period-title" className="asset-period-report">
        <DocumentLetterhead />
        <div className="asset-period-header asset-period-screen-only">
          <div>
            <p className="asset-page-eyebrow">Rapport patrimonial</p>
            <h2 id="asset-period-title">État périodique du matériel</h2>
            <p>Choisissez la période demandée, ajoutez une note, puis transmettez l’état à l’Associé-Gérant.</p>
          </div>
          <label className="asset-period-selector">
            <CalendarDays className="h-4 w-4" />
            <span>Période</span>
            <input type="month" max={today.slice(0, 7) || undefined} value={reportPeriod} onChange={(event) => { setReportPeriodOverride(event.target.value); setPeriodError(""); setPeriodMessage(""); }} />
          </label>
        </div>
        <div className="asset-period-print-heading">
          <h1>État périodique du matériel</h1>
          <p>{reportPeriod ? new Intl.DateTimeFormat("fr-CD", { month: "long", year: "numeric", timeZone: "Africa/Kinshasa" }).format(new Date(`${reportPeriod}-15T12:00:00Z`)) : "Période non sélectionnée"} · situation au {periodReport ? formatDate(periodReport.through) : "—"}</p>
        </div>
        {periodError && <p role="alert" className="asset-period-screen-only rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{periodError}</p>}
        {periodMessage && <p role="status" className="asset-period-screen-only rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{periodMessage}</p>}
        {periodLoading ? (
          <p className="asset-period-loading">Préparation de l’état…</p>
        ) : periodReport ? (
          <>
            <div className="asset-period-stats">
              <article><span>Biens inventoriés</span><strong>{periodReport.total}</strong></article>
              <article><span>En service</span><strong>{periodReport.active}</strong></article>
              <article><span>En maintenance</span><strong>{periodReport.maintenance}</strong></article>
              <article><span>Sortis</span><strong>{periodReport.disposed}</strong></article>
              <article><span>Mouvements de la période</span><strong>{periodReport.movementCount}</strong></article>
            </div>
            <div className="asset-period-values">
              {Object.entries(periodReport.totals).filter(([code]) => code === "USD").map(([code, values]) => (
                <p key={code}>Valeur d’acquisition détenue : <strong>{formatAmount(values.acquisitionCost, code)}</strong><span> · Valeur nette indicative : <strong>{formatAmount(values.netBookValue, code)}</strong></span></p>
              ))}
              {!periodReport.totals.USD && <p>Aucune valeur en USD pour cette période.</p>}
            </div>
            {periodReport.assets.some((asset) => asset.status !== "DISPOSED" && usefulLifeProgress(asset.inServiceAt, asset.usefulLifeMonths, periodReport.through).percentUsed >= 80) && <p role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">Alerte : {periodReport.assets.filter((asset) => asset.status !== "DISPOSED" && usefulLifeProgress(asset.inServiceAt, asset.usefulLifeMonths, periodReport.through).percentUsed >= 80).length} bien(s) ont consommé au moins 80 % de leur durée prévue.</p>}
            <div className="overflow-x-auto">
              <table className="asset-period-table">
                <thead><tr><th>N° inventaire</th><th>Matériel</th><th>Quantité restante</th><th>État à la clôture</th><th>Durée utilisée / restante</th><th>Affectation / lieu</th><th>Acquisition</th><th>Mise en service</th><th>Valeur nette indicative</th></tr></thead>
                <tbody>{periodReport.assets.map((asset) => (
                  <tr key={asset.id}>
                    <td>{asset.assetNumber}</td>
                    <td><strong>{asset.name}</strong><small>{asset.category}</small></td>
                    <td>{asset.quantity} / {asset.originalQuantity}<small>{asset.quantity < asset.originalQuantity ? `${asset.originalQuantity - asset.quantity} unité(s) diminuée(s)` : "Aucune diminution"}</small></td>
                    <td>{statusLabel(asset.status)}</td>
                    <td>{(() => { const progress = usefulLifeProgress(asset.inServiceAt, asset.usefulLifeMonths, periodReport.through); return <><strong className={progress.percentUsed >= 80 ? "text-amber-800" : ""}>{progress.percentUsed}% utilisé · {progress.percentRemaining}% restant</strong><small>{Math.floor(progress.remainingMonths / 12)} an(s) et {progress.remainingMonths % 12} mois restants{progress.percentUsed >= 80 && asset.status !== "DISPOSED" ? " · À surveiller" : ""}</small></>; })()}</td>
                    <td>{[asset.assignedTo, asset.location].filter(Boolean).join(" · ") || "Non affecté"}</td>
                    <td>{formatAcquiredAt(asset)}</td>
                    <td>{formatDate(asset.inServiceAt)}</td>
                    <td>{asset.status === "DISPOSED" ? "—" : formatAmount(asset.netBookValue, asset.currency)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {!periodReport.assets.length && <p className="asset-period-empty">Aucun matériel enregistré à cette date.</p>}
            </div>
            <div className="asset-period-movements">
              <h3>Mouvements enregistrés pendant la période</h3>
              {periodReport.movements.length ? (
                <div className="overflow-x-auto">
                  <table className="asset-period-table">
                    <thead><tr><th>Date</th><th>N° inventaire</th><th>Matériel</th><th>Événement</th><th>Observation</th></tr></thead>
                    <tbody>{periodReport.movements.map((movement) => (
                      <tr key={movement.id}>
                        <td>{formatDate(movement.date)}</td>
                        <td>{movement.assetNumber}</td>
                        <td>{movement.assetName}</td>
                        <td>{movementTypeLabel(movement.type)}</td>
                        <td>{movement.description || "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="asset-period-empty">Aucun mouvement pendant cette période.</p>}
            </div>
            <label className="asset-period-note asset-period-screen-only">
              Note pour l’Associé-Gérant
              <textarea maxLength={1000} required rows={3} value={periodNote} onChange={(event) => setPeriodNote(event.target.value)} placeholder="Ex. Deux ordinateurs nécessitent un entretien préventif…" />
            </label>
            <p className="asset-period-print-note"><strong>Observation :</strong> {periodNote.trim() || "Aucune observation ajoutée."}</p>
            <div className="asset-period-actions asset-period-screen-only">
              <button type="button" onClick={printPeriodReport} disabled={!periodReport} className="asset-period-secondary"><Printer className="h-4 w-4" /> Imprimer l’état</button>
              { ["COMPANY_ADMIN", "FINANCE_MANAGER", "ACCOUNTANT", "CASHIER"].includes(userRole) && (
                <button type="button" onClick={() => void sendPeriodReport()} disabled={sendingPeriodReport || periodLoading || !periodNote.trim()} className="asset-period-send"><Send className="h-4 w-4" />{sendingPeriodReport ? "Transmission…" : "Transmettre au Gérant"}</button>
              )}
            </div>
            <p className="asset-period-footnote">Les biens sortis restent visibles dans l’inventaire mais sont exclus des valeurs détenues. La valeur nette est estimative et ne génère pas d’écriture comptable.</p>
            <DocumentFooter />
          </>
        ) : null}
      </section>}

      {activeTab === "new" &&
        canManageRegistry && (
          <form
            id="asset-panel-new"
            role="tabpanel"
            aria-labelledby="asset-tab-new"
            onSubmit={createAsset}
            className="grid gap-4 rounded-2xl border border-blue-100 bg-blue-50/40 p-5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <h2 className="font-semibold text-slate-900 sm:col-span-2 xl:col-span-4">
              Fiche du bien patrimonial
            </h2>
            <p className="sm:col-span-2 xl:col-span-4 text-xs text-slate-600">Pour le registre officiel, renseignez {automaticAssetCode ? "le numéro du local" : "le code du bien"}, la désignation, le compte, l’année d’acquisition et la date de mise en service. Les montants peuvent rester à zéro.</p>

            <div className="space-y-2 text-sm font-medium text-slate-700">
              <div>N° d’enregistrement</div>
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-slate-600">Attribué automatiquement</p>
            </div>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Code du bien
              {automaticAssetCode ? <>
                <input readOnly aria-label="Code du bien automatique" value={automaticCodePreview ?? ""} placeholder="Généré automatiquement" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono" />
                <span className="block text-xs font-normal text-slate-500">CTRS/01, numéro du local, compte OHADA et quantité initiale.</span>
              </> : <>
                <input required minLength={2} maxLength={60} value={assetNumber} onChange={(event) => setAssetNumber(event.target.value)} placeholder="Ex. MAT-2026-001" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
                <span className="block text-xs font-normal text-slate-500">Ce code peut être utilisé sur plusieurs biens.</span>
              </>}
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Désignation
              <input
                required
                minLength={2}
                maxLength={180}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ex. Ordinateur portable"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <fieldset className="space-y-3 rounded-xl border border-blue-100 bg-white p-4 sm:col-span-2 xl:col-span-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">Catégorisation *</legend>
              <p className="text-xs leading-5 text-slate-500">Choisissez la famille, la sous-catégorie puis le compte correspondant au bien.</p>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="space-y-2 text-sm font-medium text-slate-700">Famille
                  <select required value={categoryFamily} onChange={(event) => { setCategoryFamily(event.target.value); setCategoryGroup(""); setCategory(""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                    <option value="">Choisir une famille</option>
                    {FIXED_ASSET_CATEGORY_TREE.map((family) => <option key={family.code} value={family.code}>{family.code} · {family.label}</option>)}
                  </select>
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700">Sous-catégorie
                  <select required disabled={!categoryFamilyNode} value={categoryGroup} onChange={(event) => { const nextGroup = categoryFamilyNode?.children?.find((item) => item.code === event.target.value); setCategoryGroup(event.target.value); setCategory(nextGroup && !nextGroup.children?.length && listAssetCategoryOptions(nextGroup).length === 1 ? formatAssetCategory(nextGroup) : ""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50">
                    <option value="">Choisir une sous-catégorie</option>
                    {(categoryFamilyNode?.children ?? []).map((group) => <option key={group.code} value={group.code}>{group.code} · {group.label}</option>)}
                  </select>
                </label>
                {categoryGroupNode && (categoryGroupNode.children?.length || listAssetCategoryOptions(categoryGroupNode).length > 1) ? (
                  <label className="space-y-2 text-sm font-medium text-slate-700">Catégorie précise
                    <select required value={categoryPath?.group.code === categoryGroup ? category : ""} onChange={(event) => setCategory(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                      <option value="">Choisir le compte d’immobilisation</option>
                      {listAssetCategoryAccounts(categoryGroupNode).map((item) => { const options = listAssetCategoryOptions(item); return options.length > 1 ? <optgroup key={item.code} label={formatAssetCategory(item)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup> : <option key={item.code} value={options[0].value}>{options[0].label}</option>; })}
                    </select>
                  </label>
                ) : <div className="flex items-end"><p className="w-full rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">{category ? `Compte sélectionné : ${category}` : "Sélectionnez une sous-catégorie."}</p></div>}
              </div>
            </fieldset>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Année d’acquisition
              <input required type="number" inputMode="numeric" min="1000" max={today ? Number(today.slice(0, 4)) : undefined} step="1" value={acquisitionYear} onChange={event => setAcquisitionYear(event.target.value)} placeholder="Ex. 2022" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Date de mise en service
              <input
                required
                type="date"
                min={/^[0-9]{4}$/.test(acquisitionYear) ? acquisitionYear + "-01-01" : undefined}
                max={today || undefined}
                value={inServiceAt}
                onChange={(event) => setInServiceAt(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
              <span className="block text-xs font-normal text-slate-500">Début du calcul d’amortissement indicatif.</span>
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">Quantité initiale
              <input required type="number" min="1" max="100000" step="1" value={assetQuantity} onChange={(event) => setAssetQuantity(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
              <span className="block text-xs font-normal text-slate-500">Les diminutions seront suivies dans les mouvements.</span>
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Coût d’acquisition
              <input
                type="number"
                min="0"
                step="0.01"
                value={acquisitionCost}
                onChange={(event) => setAcquisitionCost(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Valeur résiduelle
              <input
                type="number"
                min="0"
                step="0.01"
                value={residualValue}
                onChange={(event) => setResidualValue(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Durée d’usage (mois)
              <input
                required
                type="number"
                min="12"
                max="600"
                step="1"
                value={usefulLifeMonths}
                onChange={(event) => setUsefulLifeMonths(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Devise
              <input value="USD" readOnly className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              {automaticAssetCode ? "Responsable du local" : "Affecté à"}
              <input
                maxLength={160}
                value={assignedTo}
                disabled={automaticAssetCode && !sharedOfficeNames}
                onChange={(event) => setAssignedTo(event.target.value)}
                placeholder={automaticAssetCode ? (officeResponsible(assetOfficeKey(location)) || "Nom du responsable du local") : "Nom du membre du cabinet"}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Nom du local
              <input
                maxLength={160}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Ex. Bureau comptabilité"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">Numéro du local
              <input name="locationCode" required={automaticAssetCode} value={newLocationCode} onChange={(event) => setNewLocationCode(event.target.value)} inputMode="numeric" pattern="[0-9]+" maxLength={40} placeholder="Ex. 11" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">État physique
              <select name="physicalCondition" defaultValue="GOOD" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Non renseigné</option>{assetPhysicalConditions.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700 sm:col-span-2">
              Observation (facultative)
              <input
                maxLength={240}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700 sm:col-span-2 xl:col-span-4">Photo du matériel · JPG ou PNG, 2 Mo maximum
              <input type="file" name="assetPhoto" accept="image/jpeg,image/png" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "Enregistrement…" : "Enregistrer le bien"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("register")}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700"
              >
                Annuler
              </button>
            </div>
          </form>
        )}

      {activeTab === "register" && <section id="asset-panel-register" role="tabpanel" aria-labelledby="asset-tab-register" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <div>
            <h2 className="font-semibold text-slate-900">
              Registre des immobilisations
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Biens suivis par numéro d’inventaire, affectation et état.
            </p>
          </div>
          <Building2 className="h-5 w-5 text-blue-600" />
        </div>
        <div className="support-asset-filters grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
          <label className="grid gap-1 text-sm">Rechercher un bien
            <input type="search" value={assetSearch} onChange={(event) => setAssetSearch(event.target.value)} placeholder="Inventaire, désignation, personne ou lieu" className="border px-3" />
          </label>
          <label className="grid gap-1 text-sm">Famille SYSCOHADA
            <select value={assetCategoryFamily} onChange={(event) => { setAssetCategoryFamily(event.target.value); setAssetCategoryFilter(""); }} className="border px-3">
              <option value="">Toutes les familles</option>
              {FIXED_ASSET_CATEGORY_TREE.map((family) => <option key={family.code} value={family.code}>{family.code} · {family.label}</option>)}
              <option value="legacy">Anciennes catégories</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">Catégorie précise
            <select value={assetCategoryFilter} onChange={(event) => setAssetCategoryFilter(event.target.value)} className="border px-3">
              <option value="">Toutes les sous-catégories</option>
              {filterCategoryChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
              {(!assetCategoryFamily || assetCategoryFamily === "legacy") && knownLegacyCategories.length > 0 && <optgroup label="Anciennes catégories conservées">{knownLegacyCategories.map((value) => <option key={value} value={value}>{value}</option>)}</optgroup>}
            </select>
          </label>
          <label className="grid gap-1 text-sm">État du bien
            <select value={assetStatus} onChange={(event) => setAssetStatus(event.target.value)} className="border px-3">
              <option value="">Tous les statuts</option>
              {["ACTIVE", "MAINTENANCE", "DISPOSED"].map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-1 pt-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Mode de consultation">
            <button type="button" aria-pressed={!showLandlord} onClick={() => { setLandlordView(false); setOfficeView({ mode: "offices" }); setExpandedAssetId(""); }} className="min-h-10 rounded-xl border px-3 text-sm font-semibold aria-pressed:border-blue-200 aria-pressed:bg-blue-50 aria-pressed:text-blue-800">Par local</button>
            {landlord.length > 0 && <button type="button" aria-pressed={showLandlord} onClick={() => { setLandlordView(true); setOfficeView({mode:"offices"}); setAssetSearch(""); setAssetCategoryFamily(""); setAssetCategoryFilter(""); setAssetStatus(""); }} className="min-h-10 rounded-xl border px-3 text-sm font-semibold aria-pressed:border-blue-200 aria-pressed:bg-blue-50 aria-pressed:text-blue-800">Bailleur</button>}
          </div>
          {!loading && officeView.mode === "offices" && <span className="text-sm text-slate-600" role="status">{assetOffices.filter((office) => office.key).length} local/locaux · {(showLandlord ? 0 : visibleAssets.length) + matchingDrafts.length} bien(s)</span>}
          {!showLandlord && officeView.mode !== "office" && <button type="button" disabled={loading || !printAssets.length} onClick={() => printCurrentList()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"><Printer className="h-4 w-4" aria-hidden="true" />{filtersForPrint ? "Imprimer les résultats" : "Imprimer tous les locaux"}</button>}
        </div>
        {!showLandlord && officeView.mode === "offices" && <div className="mx-4 mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2" role="group" aria-label="Impression de tous les locaux">
          <span className="mr-1 text-xs font-semibold text-slate-700">Tous les locaux · une fiche par local</span>
          <button type="button" disabled={loading || !allOfficePrintAssets.length} onClick={() => printCurrentList("quantities-only")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"><Printer className="h-4 w-4" aria-hidden="true" /> Avec quantités, sans valeurs</button>
          <button type="button" disabled={loading || !allOfficePrintAssets.length} onClick={() => printCurrentList("values-only")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"><Printer className="h-4 w-4" aria-hidden="true" /> Avec valeurs, sans quantités</button>
        </div>}
        {officeView.mode === "office" && <div className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2">
          <button type="button" className="min-h-10 rounded-lg px-2 text-sm font-semibold text-blue-800 hover:bg-blue-50" onClick={() => { setOfficeView({ mode: "offices" }); setExpandedAssetId(""); }}>← Retour aux locaux</button>
          <p className="min-w-0 break-words text-sm text-slate-700" role="status"><strong>{officeView.label}</strong> · {displayedAssets.length + displayedDrafts.length} bien(s)</p>
          <button type="button" disabled={loading || !printAssets.length} onClick={() => printCurrentList()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50 sm:ml-auto"><Printer className="h-4 w-4" aria-hidden="true" /> Imprimer ce local</button>
        </div>}
        {automaticAssetCode && !showLandlord && officeView.mode === "office" && officeView.key && sharedOfficeNames && (
          <div className="mx-4 mt-2 rounded-xl border border-slate-200 bg-white p-3">
            {canManageRegistry && assets.some(asset => asset.status !== "DISPOSED" && assetOfficeKey(asset.location) === officeView.key) ? (
              <form key={JSON.stringify([officeView.key, officeResponsible(officeView.key)])} onSubmit={event => void saveLocalResponsible(event, officeView.label)} className="flex flex-wrap items-end gap-2">
                <label className="grid grow gap-1 text-sm font-semibold text-slate-700">
                  Responsable du local
                  <input name="officeResponsible" maxLength={160} defaultValue={officeResponsible(officeView.key) ?? ""} placeholder="Nom du responsable" className="rounded-lg border border-slate-200 px-3 py-2" />
                </label>
                <button disabled={savingOfficeName} type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Enregistrer pour ce local</button>
              </form>
            ) : <p className="text-sm text-slate-700">Responsable du local : {officeResponsible(officeView.key) || "Non renseigné"}</p>}
            <p className="mt-1 text-xs text-slate-600">Nom partagé par les matériels de ce local et son visa à l'impression.</p>
          </div>
        )}
        {!showLandlord && hiddenDrafts.length > 0 && <div className="mx-4 mt-3 text-sm text-slate-700">
          <button type="button" aria-expanded={showHiddenDrafts} aria-controls="hidden-draft-list" onClick={() => setShowHiddenDrafts(!showHiddenDrafts)} className="rounded-lg px-2 py-2 font-semibold text-slate-700 hover:bg-slate-100">Fiches masqu&eacute;es auparavant ({hiddenDrafts.length})</button>
          {showHiddenDrafts && <ul id="hidden-draft-list" className="divide-y rounded-xl border border-slate-200 bg-white">{hiddenDrafts.map(draft=><li key={draft.code} className="flex flex-wrap items-center justify-between gap-2 p-3"><span>{draft.name} <small className="block text-slate-600">{draft.office}</small></span><button type="button" disabled={!!removingDraftCode} onClick={() => void permanentlyRemoveDraft(draft)} aria-label={"Retirer définitivement "+draft.name} className="min-h-10 rounded-lg px-3 font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50">Retirer</button></li>)}</ul>}
        </div>}
        {!!draftVisibilityMessage && <p role="status" className="mx-4 mt-2 text-xs text-slate-700">{draftVisibilityMessage}</p>}
        {intakeError && <p role="status" className="mx-4 mt-3 text-sm text-amber-800">Le relev&eacute; du cabinet n&apos;a pas pu &ecirc;tre charg&eacute;.</p>}
        {!showLandlord && agingAssets.length > 0 && <p role="status" className="mx-4 mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">À surveiller : {agingAssets.length} bien(s) ont consommé au moins 80 % de leur durée prévue. Planifiez un entretien ou un remplacement.</p>}
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">
            Chargement du patrimoine…
          </p>

        ) : officeView.mode === "offices" && assetOffices.length ? (
          <ul aria-label="Locaux" className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {assetOffices.map((office) => (
              <li key={office.key} className="min-w-0">
                <button type="button" onClick={() => { setOfficeView({ mode: "office", key: office.key, label: office.label }); setExpandedAssetId(""); }} className="flex min-h-20 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1"><strong className="block break-words text-sm text-slate-900">{office.label}</strong><span className="mt-0.5 block text-xs text-slate-600">{office.count} {office.count === 1 ? "bien" : "biens"}</span></span>
                  <span className="shrink-0 font-semibold text-blue-800" aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        ) : displayedAssets.length || displayedDrafts.length ? (
          <ul aria-label="Biens patrimoniaux" className="grid items-start gap-3 px-3 py-3 sm:grid-cols-2 sm:px-4 xl:grid-cols-3">
            {displayedDrafts.map(draft => <li key={draft.code} className="min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm">
              <div className="flex min-h-[4.5rem] items-start justify-between gap-2">
                <div className="min-w-0"><strong className="block break-words text-sm text-slate-900">{draft.name}</strong><span className="block text-xs text-slate-600">N&deg; {draft.code}</span></div>
                {draft.owner === "CABINET" && <div className="flex shrink-0 flex-wrap items-center justify-end gap-1"><button type="button" onClick={() => completeDraft({...draft, office:draft.location})} className="shrink-0 rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800 focus-visible:outline-2 focus-visible:outline-blue-700">&Agrave; compl&eacute;ter</button><button type="button" disabled={!!removingDraftCode} onClick={() => void permanentlyRemoveDraft(draft)} aria-label={"Retirer définitivement : "+draft.name} title="Retirer définitivement de la liste À compléter" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-rose-800 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-700 disabled:opacity-50">Retirer</button></div>}
              </div>
            </li>)}
            {displayedAssets.map((asset) => (
              <li key={asset.id} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:border-blue-300">



                <article className="grid grid-cols-[minmax(0,1fr)_auto] items-start">
                  <button type="button" onClick={() => setDetailsAsset(asset)} aria-label={`Ouvrir la fiche de ${asset.name}`} className="min-h-24 min-w-0 rounded-tl-xl px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-semibold text-white" aria-hidden="true">{asset.name.slice(0, 2).toLocaleUpperCase("fr")}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold leading-5 text-slate-900" title={asset.name}>{asset.name}</span>
                        <span className="block truncate text-xs leading-4 text-slate-600">{asset.registryNumber == null ? "" : `N° ${asset.registryNumber} · `}Code : {asset.assetNumber}</span>
                      </span>
                      <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-blue-900">{inventorySurface(asset.name, asset.notes) ?? `Qté ${asset.quantity}`}</span>
                    </span>
                    <span title={asset.category} className="mt-1.5 block truncate text-xs text-slate-600">{asset.category}</span>
                  </button>
                  <button type="button" aria-label={`Plus d’actions pour ${asset.name}`} aria-expanded={activeAssetActions === asset.id} onClick={() => setActiveAssetActions(activeAssetActions === asset.id ? "" : asset.id)} className="mt-1 min-h-11 w-10 shrink-0 text-lg font-bold text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700" title="Plus d’actions"><span aria-hidden="true">⋯</span></button>
                  {activeAssetActions === asset.id && <div className="col-span-2 flex flex-wrap items-center justify-end gap-1 border-t border-slate-100 px-2 py-1">
                    {canManageRegistry && <><button type="button" onClick={() => openAssetEdit(asset)} aria-label={`Modifier ${asset.name}`} title="Modifier" className="rounded-lg p-2 text-slate-500 hover:bg-amber-50 hover:text-amber-700"><Pencil className="h-4 w-4" /></button><button type="button" onClick={() => void deleteAsset(asset)} aria-label={`Supprimer ${asset.name}`} title="Supprimer" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button></>}
                    {asset.status !== "DISPOSED" &&
                      [
                        "COMPANY_ADMIN",
                        "ACCOUNTANT",
                        "FINANCE_MANAGER",
                      ].includes(userRole) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMovementAsset(asset);
                            setMovementType("ASSIGNMENT");
                            setMovementDate(
                              today,
                            );
                          }}
                          aria-label={`Ajouter un mouvement pour ${asset.name}`}
                          title="Mouvement"
                          className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Wrench className="h-4 w-4" />
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedAssetId(
                          expandedAssetId === asset.id ? "" : asset.id,
                        )
                      }
                      aria-label={`Afficher l’historique de ${asset.name}`}
                      aria-expanded={expandedAssetId === asset.id}
                      title="Historique"
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    >
                      <Clock3 className="h-4 w-4" />
                    </button>
                  </div>}
                </article>
                {expandedAssetId === asset.id && (
                  <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Historique des mouvements
                    </h3>
                    {asset.movements.length ? (
                      <ul className="mt-2 space-y-2">
                        {asset.movements.map((movement) => (
                          <li
                            key={movement.id}
                            className="flex flex-col justify-between gap-1 text-xs text-slate-600 sm:flex-row"
                          >
                            <span>
                              <strong className="font-medium text-slate-800">
                                {movementOptions.find(
                                  (option) =>
                                    option.value === movement.movementType,
                                )?.label ?? "Acquisition"}
                              </strong>
                              {movement.description
                                ? ` · ${movement.description}`
                                : ""}
                              {movement.quantityDelta ? ` · ${movement.quantityDelta > 0 ? "+" : ""}${movement.quantityDelta} unité(s)` : ""}
                            </span>
                            <span>
                              {movement.movementType === "ACQUISITION" && asset.acquisitionYearOnly ? inventoryAcquisitionYear(movement.movementDate) : formatDate(movement.movementDate)}
                              {movement.toAssignee
                                ? ` · ${movement.toAssignee}`
                                : ""}
                              {movement.toLocation
                                ? ` · ${movement.toLocation}`
                                : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">
                        Aucun mouvement enregistré.
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-10 text-center">
            <Building2 className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              {error ? "Registre indisponible" : assets.length ? "Aucun bien ne correspond aux filtres" : "Aucun bien patrimonial enregistré"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ajoutez ici les biens durables du cabinet et suivez leur état au fil des périodes.
            </p>
          </div>
        )}
      </section>}

      {editingAsset && canManageRegistry && (
        <div role="dialog" aria-modal="true" aria-labelledby="asset-edit-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
          <form key={editingAsset.id} onSubmit={saveAssetEdit} className="my-auto grid w-full max-w-4xl gap-4 rounded-2xl bg-white p-5 shadow-2xl sm:grid-cols-2">
            <div className="sm:col-span-2"><h2 id="asset-edit-title" className="text-lg font-semibold text-slate-900">Modifier le matériel</h2><p className="mt-1 text-sm text-slate-500">{editingAsset.registryNumber == null ? "" : `N° ${editingAsset.registryNumber} · `}{editingAsset.assetNumber} · Les changements sont inscrits au journal d’audit.</p></div>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Code du bien
              {automaticAssetCode ? <>
                <input readOnly name="assetNumber" value={editCode ?? editingAsset.assetNumber} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono" />
                <span aria-live="polite" className="text-xs font-normal text-slate-500">{editCode
                  ? "Recalculé à partir du local, du compte et de la quantité actuelle. Appliqué à l’enregistrement."
                  : "Code existant conservé tant que le numéro du local, le compte ou la quantité manque."}</span>
              </> : <input required minLength={2} maxLength={60} name="assetNumber" defaultValue={editingAsset.assetNumber} className="rounded-xl border border-slate-200 px-3 py-2.5" />}
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Désignation<input required minLength={2} maxLength={180} name="name" defaultValue={editingAsset.name} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Quantité actuelle<input type="number" inputMode="numeric" name="quantity" min={1} max={100000} step={1} required disabled={editingAsset.status === "DISPOSED"} value={editCodeInputs.quantity} onChange={(event) => setEditCodeInputs((previous) => ({ ...previous, quantity: event.target.value }))} className="rounded-xl border border-slate-200 px-3 py-2.5 disabled:bg-slate-100" /><span className="text-xs font-normal text-slate-500">Les ajustements sont conservés dans l’historique.</span></label>
            <EditAssetCategory initialCategory={editingAsset.category} onCategoryChange={(category) => setEditCodeInputs((previous) => ({ ...previous, category }))} />
            <label className="grid gap-1 text-sm font-medium text-slate-700">N° de série fabricant<input maxLength={120} name="serialNumber" defaultValue={editingAsset.serialNumber ?? ""} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">{automaticAssetCode ? "Responsable du local" : "Affecté à"}<input maxLength={160} name={automaticAssetCode && sharedOfficeNames ? "officeResponsibleName" : "assignedTo"} defaultValue={automaticAssetCode && sharedOfficeNames ? "" : editingAsset.assignedTo ?? ""} placeholder={automaticAssetCode && sharedOfficeNames ? (officeResponsible(assetOfficeKey(editingAsset.location)) || "Nom du responsable") : undefined} disabled={automaticAssetCode && (!sharedOfficeNames || editingAsset.status === "DISPOSED")} className="rounded-xl border border-slate-200 px-3 py-2.5" />{automaticAssetCode && sharedOfficeNames && <span className="text-xs font-normal text-slate-500">Nouveau nom appliqué à tous les matériels du local choisi. Laisser vide pour ne pas le changer.</span>}</label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Nom du local<input maxLength={160} name="location" defaultValue={editingAsset.location ?? ""} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Numéro du local<input maxLength={40} name="locationCode" inputMode="numeric" pattern="[0-9]+" value={editCodeInputs.local} onChange={(event) => setEditCodeInputs((previous) => ({ ...previous, local: event.target.value }))} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">État physique<select name="physicalCondition" defaultValue={editingAsset.physicalCondition ?? ""} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Non renseigné</option>{assetPhysicalConditions.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Année d’acquisition<input required type="number" inputMode="numeric" min="1000" max={today ? Number(today.slice(0, 4)) : undefined} step="1" name="acquisitionYear" defaultValue={editingAsset.acquiredAt.slice(0, 4)} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Mise en service<input required type="date" max={today || undefined} name="inServiceAt" defaultValue={editingAsset.inServiceAt.slice(0, 10)} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Coût d’acquisition (USD)<input type="number" min="0" step="0.01" name="acquisitionCost" inputMode="decimal" defaultValue={editingAsset.currency === "USD" ? editingAsset.acquisitionCost : ""} className="rounded-xl border border-slate-200 px-3 py-2.5" />{editingAsset.currency !== "USD" && <span className="text-xs font-normal text-slate-500">Montant actuel : {formatAmount(editingAsset.acquisitionCost, editingAsset.currency)}. Saisis le nouveau montant en USD. Sans saisie, le montant et la devise restent inchangés.</span>}</label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Valeur résiduelle (USD)<input type="number" min="0" step="0.01" name="residualValue" inputMode="decimal" defaultValue={editingAsset.currency === "USD" ? editingAsset.residualValue : ""} className="rounded-xl border border-slate-200 px-3 py-2.5" />{editingAsset.currency !== "USD" && Number(editingAsset.residualValue) > 0 && <span className="text-xs font-normal text-slate-500">Valeur actuelle : {formatAmount(editingAsset.residualValue, editingAsset.currency)}.</span>}</label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Durée d’utilisation (mois)<input required type="number" min="12" max="600" step="1" name="usefulLifeMonths" defaultValue={editingAsset.usefulLifeMonths} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Devise<input readOnly value={editingAsset.currency === "USD" ? "USD" : editingAsset.currency + " (historique ; nouvelle saisie en USD)"} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Observation<textarea maxLength={1000} rows={3} name="notes" defaultValue={editingAsset.notes ?? ""} className="rounded-xl border border-slate-200 px-3 py-2.5" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Photo du matériel · JPG ou PNG, 2 Mo max<input type="file" name="photo" accept="image/jpeg,image/png" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />{editingAsset.hasPhoto && <span className="text-xs text-slate-500">Une photo est déjà enregistrée. La nouvelle la remplacera.</span>}</label>
            {editingAsset.hasPhoto && <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2"><input type="checkbox" name="removePhoto" /> Supprimer la photo actuelle</label>}
            {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
            <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setEditingAsset(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm">Annuler</button><button type="submit" disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">{saving ? "Enregistrement…" : "Enregistrer les modifications"}</button></div>
          </form>
        </div>
      )}

      {detailsAsset && <div role="dialog" aria-modal="true" aria-labelledby="asset-details-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
        <section className="my-auto w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Fiche du matériel</p><h2 id="asset-details-title" className="mt-1 text-xl font-semibold text-slate-900">{detailsAsset.name}</h2><p className="mt-1 text-sm text-slate-500">{detailsAsset.assetNumber} · {detailsAsset.category}</p></div><button type="button" onClick={() => setDetailsAsset(null)} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Fermer</button></div>
          <div className="grid gap-5 p-5 md:grid-cols-[220px_1fr]">
            <div className="flex min-h-44 items-center justify-center overflow-hidden rounded-xl bg-slate-100">{detailPhoto?.assetId === detailsAsset.id ? <Image src={detailPhoto.url} alt={`Photo de ${detailsAsset.name}`} width={640} height={480} unoptimized className="h-full max-h-64 w-full object-cover" /> : <div className="p-6 text-center text-sm text-slate-500"><ImagePlus className="mx-auto mb-2 h-7 w-7 text-slate-400" />{detailsAsset.hasPhoto ? "Chargement de la photo…" : "Aucune photo enregistrée"}</div>}</div>
            <dl className="grid content-start gap-x-4 gap-y-3 sm:grid-cols-2">{[["Statut", statusLabel(detailsAsset.status)], ["État physique", physicalConditionLabel(detailsAsset.physicalCondition)], ["Code du local", detailsAsset.locationCode || "—"], ...(inventorySurface(detailsAsset.name, detailsAsset.notes) ? [["Surface", inventorySurface(detailsAsset.name, detailsAsset.notes)]] : [["Quantité restante", `${detailsAsset.quantity} unité(s)`], ["Quantité initiale", `${detailsAsset.originalQuantity} unité(s)`], ["Quantité diminuée", `${Math.max(0, detailsAsset.originalQuantity - detailsAsset.quantity)} unité(s)`]]), ["N° d’enregistrement", detailsAsset.registryNumber ?? "—"], ["N° de série fabricant", detailsAsset.serialNumber || "—"], [automaticAssetCode ? "Responsable du local" : "Affecté à", (automaticAssetCode ? officeResponsible(assetOfficeKey(detailsAsset.location)) : detailsAsset.assignedTo) || "Non renseigné"], ["Lieu", detailsAsset.location || "Non précisé"], ["Acquisition", formatAcquiredAt(detailsAsset)], ["Mise en service", formatDate(detailsAsset.inServiceAt)], ["Coût d’acquisition", formatAmount(detailsAsset.acquisitionCost, detailsAsset.currency)], ["Amortissement estimé", formatAmount(detailsAsset.accumulatedDepreciation, detailsAsset.currency)], ["Valeur nette indicative", formatAmount(detailsAsset.netBookValue, detailsAsset.currency)], ["Durée prévue", `${detailsAsset.usefulLifeMonths} mois`]].map(([label, value]) => <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-sm font-medium text-slate-800">{value}</dd></div>)}</dl>
          </div>
          {detailsAsset.notes && <div className="border-t border-slate-100 px-5 py-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Observation</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{detailsAsset.notes}</p></div>}
          {detailsAsset.movements.length > 0 && <div className="border-t border-slate-100 px-5 py-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Derniers mouvements</h3><ul className="mt-2 space-y-2">{detailsAsset.movements.slice(0, 5).map((movement) => <li key={movement.id} className="flex justify-between gap-3 text-xs text-slate-600"><span>{movementTypeLabel(movement.movementType)}{movement.quantityDelta ? ` · ${movement.quantityDelta > 0 ? "+" : ""}${movement.quantityDelta} unité(s)` : ""}{movement.description ? ` · ${movement.description}` : ""}</span><span>{movement.movementType === "ACQUISITION" && detailsAsset.acquisitionYearOnly ? inventoryAcquisitionYear(movement.movementDate) : formatDate(movement.movementDate)}</span></li>)}</ul></div>}
        </section>
      </div>}

      {movementAsset &&
        ["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER"].includes(
          userRole,
        ) && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="asset-movement-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          >
            <form
              onSubmit={saveMovement}
              className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            >
              <div>
                <h2
                  id="asset-movement-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Mouvement du bien
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {movementAsset.assetNumber} · {movementAsset.name}
                </p>
              </div>
              <label className="block space-y-2 text-sm font-medium text-slate-700">
                Événement *
                <select
                  value={movementType}
                  onChange={(event) =>
                    setMovementType(event.target.value as MovementType)
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                >
                  {movementOptions.map((option) => (
                    <option key={option.value} value={option.value} disabled={option.value === "QUANTITY_DECREASE" && movementAsset.quantity <= 1}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-2 text-sm font-medium text-slate-700">
                Date du mouvement *
                <input
                  required
                  type="date"
                  max={today || undefined}
                  value={movementDate}
                  onChange={(event) => setMovementDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                />
              </label>
              {["QUANTITY_INCREASE", "QUANTITY_DECREASE"].includes(movementType) && <label className="block space-y-2 text-sm font-medium text-slate-700">Quantité à {movementType === "QUANTITY_INCREASE" ? "ajouter" : "retirer"} · {movementAsset.quantity} restante(s)<input required type="number" name="quantity" min="1" max={movementType === "QUANTITY_DECREASE" ? movementAsset.quantity - 1 : 100000 - movementAsset.quantity} step="1" defaultValue="1" className="w-full rounded-xl border border-slate-200 px-3 py-2.5" /></label>}
              {movementType === "ASSIGNMENT" && (
                <label className="block space-y-2 text-sm font-medium text-slate-700">
                  Affecter à *
                  <input
                    required
                    name="assignedTo"
                    maxLength={160}
                    defaultValue={movementAsset.assignedTo ?? ""}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                  />
                </label>
              )}
              {movementType === "TRANSFER" && (
                <label className="block space-y-2 text-sm font-medium text-slate-700">
                  Lieu de destination *
                  <input
                    required
                    name="location"
                    maxLength={160}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                  />
                </label>
              )}
              {["MAINTENANCE", "RETURN", "DISPOSAL", "QUANTITY_INCREASE", "QUANTITY_DECREASE"].includes(movementType) && (
                <label className="block space-y-2 text-sm font-medium text-slate-700">
                  Commentaire requis *
                  <textarea
                    required
                    value={movementDescription}
                    onChange={(event) =>
                      setMovementDescription(event.target.value)
                    }
                    maxLength={500}
                    rows={3}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                  />
                </label>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMovementAsset(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {saving ? "Enregistrement…" : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        )}
      {annualPrintInventory && <div className="asset-annual-inventory-print" style={{textTransform:"uppercase"}} aria-hidden="true">
        {[...new Set(annualPrintInventory.items.map((item) => item.location || annualPrintInventory.site))].map((site) => {
          const siteItems = annualPrintInventory.items.filter((item) => (item.location || annualPrintInventory.site) === site);
          const layout = inventoryPrintColumns(siteItems.map(item => item.assetNumber), false);
          const countable = siteItems.filter(item => !inventorySurface(item.name, item.observation));
          const usdItems = siteItems.filter(item => item.currency === "USD");
          const totalUsd = usdItems.reduce((sum, item) => sum + Number(item.value), 0);
          return <section className="asset-annual-print-page" key={site}>
            <DocumentLetterhead />
            <div className="asset-annual-print-title"><h1>{inventoryPrintTitle(annualPrintInventory.year)}</h1><div><span><strong>Local :</strong> {inventoryLocalNumber(siteItems)}</span><span><strong>Nom du local :</strong> {site}</span></div></div>
            {annualPrintInventory.note && <p className="asset-annual-print-note"><strong>Observation de clôture :</strong> {annualPrintInventory.note}</p>}
            <table className="asset-annual-print-table"><colgroup>{layout.columns.map((width,index) => <col key={index} style={{width: width + "%"}} />)}</colgroup><thead><tr><th>N°</th><th>Désignation de l’article</th><th className="asset-annual-inline">Code du bien</th><th>{countable.length < siteItems.length ? "Qté / surface" : "Quantité"}</th><th>État</th><th className="asset-annual-inline">Année d’acquisition</th><th className="asset-annual-inline">Valeur (USD)</th><th>Observation</th></tr></thead><tbody>
              {siteItems.map((item, index) => <tr key={item.assetId}><td>{index + 1}</td><td><strong>{item.name}</strong></td><td className="asset-annual-inline asset-annual-mono" style={{fontSize: inventoryOneLineSize(item.assetNumber, layout.code, 8)}}>{item.assetNumber}</td><td><span style={{textTransform:"none"}}>{inventorySurface(item.name, item.observation) ?? item.quantity}</span></td><td>({inventoryConditionCode(item.condition)}) {item.conditionLabel}</td><td className="asset-annual-inline asset-annual-year">{inventoryAcquisitionYear(item.acquiredAt,item.acquisitionYear)}</td><td className="asset-annual-inline asset-annual-mono asset-annual-value" style={{fontSize: inventoryOneLineSize(inventoryUsdValue(item.value,item.currency), layout.value, 7.5)}}>{inventoryUsdValue(item.value,item.currency)}</td><td className="asset-annual-print-observation">{inventoryPrintObservation(item.name, item.observation)}</td></tr>)}
            </tbody></table>
            <div className="asset-annual-print-summary"><p>{siteItems.length} référence(s) inventoriée(s) · quantités constatées : {countable.reduce((sum, item) => sum + item.quantity, 0)}</p>{usdItems.length > 0 && <strong>Valeur (USD) : {inventoryUsdValue(totalUsd,"USD")}</strong>}</div>
            <div className="asset-print-condition-totals"><strong>état :</strong>{inventoryConditionTotals(countable).filter(item => item.quantity || (item.code !== "M" && item.code !== "NR")).map(item => <span key={item.code}>({item.code}) {item.label} : {item.quantity}</span>)}</div>
            <div className="asset-annual-signatures">{Object.entries(inventoryVisaLabels).map(([role, title]) => {
              const isDraft = annualPrintInventory.id === "draft";
              const name = role === "local"
                ? (isDraft && automaticAssetCode ? officeResponsible(assetOfficeKey(site)) : inventoryLocalResponsible(siteItems))
                : isDraft && automaticAssetCode && officeSignatories && officeSignatories.companyId === printCompanyId
                  ? officeSignatories.names[role as keyof InventoryVisaNames] : undefined;
              return <div key={role}><span>{title}</span>{name && <div>{name}</div>}<small className="asset-visa-ink">Signature</small></div>;
            })}</div>
            <p className="asset-annual-print-audit">Fiche clôturée dans le logiciel par {annualPrintInventory.createdByName} · {formatDate(annualPrintInventory.createdAt)} · Exercice {annualPrintInventory.year}</p>
            <DocumentFooter />
          </section>;
        })}
      </div>}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  Archive,
  BadgeCheck,
  Building2,
  CalendarDays,
  Clock3,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Wrench,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useKinshasaDate } from "@/lib/use-kinshasa-date";
import { DocumentFooter, DocumentLetterhead } from "@/components/document-letterhead";
import {
  findAssetCategoryPath,
  FIXED_ASSET_CATEGORY_TREE,
  formatAssetCategory,
  listAssetCategoryChoices,
} from "@/lib/fixed-asset-categories";

type MovementType =
  "ASSIGNMENT" | "TRANSFER" | "MAINTENANCE" | "RETURN" | "DISPOSAL";

type AssetMovement = {
  id: string;
  movementType: string;
  movementDate: string;
  fromAssignee: string | null;
  toAssignee: string | null;
  fromLocation: string | null;
  toLocation: string | null;
  description: string | null;
};

type FixedAsset = {
  id: string;
  assetNumber: string;
  name: string;
  category: string;
  serialNumber: string | null;
  acquiredAt: string;
  inServiceAt: string;
  acquisitionCost: string;
  residualValue: string;
  usefulLifeMonths: number;
  currency: string;
  status: string;
  assignedTo: string | null;
  location: string | null;
  notes: string | null;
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
    inServiceAt: string;
    currency: string;
    status: string;
    assignedTo: string | null;
    location: string | null;
    netBookValue: string;
  }>;
};

const movementOptions: { value: MovementType; label: string }[] = [
  { value: "ASSIGNMENT", label: "Affectation à un membre" },
  { value: "TRANSFER", label: "Transfert de bureau" },
  { value: "MAINTENANCE", label: "Mise en maintenance" },
  { value: "RETURN", label: "Retour en service" },
  { value: "DISPOSAL", label: "Sortie du patrimoine" },
];

type PatrimoineTab = "register" | "new" | "reports";

function subscribeToLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function requestedPeriodFromLocation() {
  return new URLSearchParams(window.location.search).get("period") ?? "";
}

function formatAmount(value: string | number, currency: string) {
  return new Intl.NumberFormat("fr-CD", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-CD", { dateStyle: "medium" }).format(
    new Date(value),
  );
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
  };
  return labels[type] ?? type;
}

export default function PatrimoinePage() {
  const today = useKinshasaDate() ?? "";
  const requestedPeriod = useSyncExternalStore(subscribeToLocation, requestedPeriodFromLocation, () => "");
  const defaultPeriod = requestedPeriod && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedPeriod) && requestedPeriod <= today.slice(0, 7)
    ? requestedPeriod
    : today.slice(0, 7);
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [assetSearch, setAssetSearch] = useState("");
  const [assetStatus, setAssetStatus] = useState("");
  const [assetCategoryFamily, setAssetCategoryFamily] = useState("");
  const [assetCategoryFilter, setAssetCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [activeTab, setActiveTab] = useState<PatrimoineTab>("register");
  const [movementAsset, setMovementAsset] = useState<FixedAsset | null>(null);
  const [movementType, setMovementType] = useState<MovementType>("ASSIGNMENT");
  const [expandedAssetId, setExpandedAssetId] = useState("");
  const [assetNumber, setAssetNumber] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [categoryFamily, setCategoryFamily] = useState("");
  const [categoryGroup, setCategoryGroup] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [acquiredAt, setAcquiredAt] = useState("");
  const [inServiceAt, setInServiceAt] = useState("");
  const [acquisitionCost, setAcquisitionCost] = useState("");
  const [residualValue, setResidualValue] = useState("0");
  const [usefulLifeMonths, setUsefulLifeMonths] = useState("60");
  const [currency, setCurrency] = useState("CDF");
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

  useEffect(() => {
    void Promise.resolve().then(loadAssets);
  }, [loadAssets]);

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
    void apiRequest<{ role: string }>("/auth/me")
      .then((user) => setUserRole(user.role))
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Impossible de vérifier les accès du compte.",
        );
      });
  }, []);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("/fixed-assets", {
        method: "POST",
        body: JSON.stringify({
          assetNumber: assetNumber.trim(),
          name: name.trim(),
          category: category.trim(),
          acquiredAt,
          inServiceAt,
          acquisitionCost,
          residualValue,
          usefulLifeMonths: Number(usefulLifeMonths),
          currency,
          ...(serialNumber.trim() ? { serialNumber: serialNumber.trim() } : {}),
          ...(assignedTo.trim() ? { assignedTo: assignedTo.trim() } : {}),
          ...(location.trim() ? { location: location.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      });
      setAssetNumber("");
      setName("");
      setCategory("");
      setCategoryFamily("");
      setCategoryGroup("");
      setSerialNumber("");
      setAcquisitionCost("");
      setResidualValue("0");
      setUsefulLifeMonths("60");
      setAssignedTo("");
      setLocation("");
      setNotes("");
      setActiveTab("register");
      setMessage("Le bien a été ajouté au registre patrimonial.");
      await loadAssets();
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
    try {
      await apiRequest(`/fixed-assets/${movementAsset.id}/movements`, {
        method: "POST",
        body: JSON.stringify({
          movementType,
          movementDate,
          ...(movementType === "ASSIGNMENT" ? { assignedTo: assignee } : {}),
          ...(movementType === "TRANSFER" ? { location: destination } : {}),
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
    [asset.assetNumber, asset.name, asset.category, asset.serialNumber, asset.assignedTo, asset.location]
      .join(" ").toLocaleLowerCase("fr").includes(search),
  );
  const activeValues = new Map<string, number>();
  for (const asset of assets) {
    if (asset.status === "DISPOSED") continue;
    activeValues.set(asset.currency, (activeValues.get(asset.currency) ?? 0) + Number(asset.netBookValue));
  }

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
          {["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER"].includes(
            userRole,
          ) && (
            <button
              type="button"
              onClick={() => {
                if (!acquiredAt) setAcquiredAt(today);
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
        <button type="button" role="tab" id="asset-tab-new" aria-selected={activeTab === "new"} aria-controls="asset-panel-new" disabled={!(["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER"].includes(userRole))} onClick={() => { if (!acquiredAt) setAcquiredAt(today); if (!inServiceAt) setInServiceAt(today || acquiredAt); setActiveTab("new"); }} className={`asset-tab ${activeTab === "new" ? "is-active" : ""}`}>
          <Plus className="h-4 w-4" /> Nouveau matériel
        </button>
        <button type="button" role="tab" id="asset-tab-reports" aria-selected={activeTab === "reports"} aria-controls="asset-panel-reports" onClick={() => setActiveTab("reports")} className={`asset-tab ${activeTab === "reports" ? "is-active" : ""}`}>
          <Printer className="h-4 w-4" /> États & impressions
        </button>
      </nav>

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
              {Object.entries(periodReport.totals).map(([code, values]) => (
                <p key={code}>Valeur d’acquisition détenue : <strong>{formatAmount(values.acquisitionCost, code)}</strong><span> · Valeur nette indicative : <strong>{formatAmount(values.netBookValue, code)}</strong></span></p>
              ))}
              {!Object.keys(periodReport.totals).length && <p>Aucun bien acquis avant la clôture de cette période.</p>}
            </div>
            <div className="overflow-x-auto">
              <table className="asset-period-table">
                <thead><tr><th>N° inventaire</th><th>Matériel</th><th>État à la clôture</th><th>Affectation / lieu</th><th>Acquisition</th><th>Mise en service</th><th>Valeur nette indicative</th></tr></thead>
                <tbody>{periodReport.assets.map((asset) => (
                  <tr key={asset.id}>
                    <td>{asset.assetNumber}</td>
                    <td><strong>{asset.name}</strong><small>{asset.category}</small></td>
                    <td>{statusLabel(asset.status)}</td>
                    <td>{[asset.assignedTo, asset.location].filter(Boolean).join(" · ") || "Non affecté"}</td>
                    <td>{formatDate(asset.acquiredAt)}</td>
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
                    <thead><tr><th>Date</th><th>N° inventaire</th><th>Matériel</th><th>Événement</th><th>Note</th></tr></thead>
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
            <p className="asset-period-print-note"><strong>Note :</strong> {periodNote.trim() || "Aucune note ajoutée."}</p>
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
        ["COMPANY_ADMIN", "ACCOUNTANT", "FINANCE_MANAGER"].includes(
          userRole,
        ) && (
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
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Numéro d’inventaire *
              <input
                required
                minLength={2}
                maxLength={60}
                value={assetNumber}
                onChange={(event) => setAssetNumber(event.target.value)}
                placeholder="Ex. MAT-2026-001"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Désignation *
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
              <legend className="px-1 text-sm font-semibold text-slate-800">Catégorisation SYSCOHADA *</legend>
              <p className="text-xs leading-5 text-slate-500">Choisissez la famille, la sous-catégorie puis le compte correspondant au bien.</p>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="space-y-2 text-sm font-medium text-slate-700">Famille
                  <select required value={categoryFamily} onChange={(event) => { setCategoryFamily(event.target.value); setCategoryGroup(""); setCategory(""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                    <option value="">Choisir une famille</option>
                    {FIXED_ASSET_CATEGORY_TREE.map((family) => <option key={family.code} value={family.code}>{family.code} · {family.label}</option>)}
                  </select>
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700">Sous-catégorie
                  <select required disabled={!categoryFamilyNode} value={categoryGroup} onChange={(event) => { const nextGroup = categoryFamilyNode?.children?.find((item) => item.code === event.target.value); setCategoryGroup(event.target.value); setCategory(nextGroup && !nextGroup.children?.length ? formatAssetCategory(nextGroup) : ""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50">
                    <option value="">Choisir une sous-catégorie</option>
                    {(categoryFamilyNode?.children ?? []).map((group) => <option key={group.code} value={group.code}>{group.code} · {group.label}</option>)}
                  </select>
                </label>
                {categoryGroupNode?.children?.length ? (
                  <label className="space-y-2 text-sm font-medium text-slate-700">Catégorie précise
                    <select required value={categoryPath?.group.code === categoryGroup ? categoryPath.item.code : ""} onChange={(event) => { const selected = categoryGroupNode.children?.find((item) => item.code === event.target.value); setCategory(selected ? formatAssetCategory(selected) : ""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                      <option value="">Choisir le compte d’immobilisation</option>
                      {categoryGroupNode.children.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.label}</option>)}
                    </select>
                  </label>
                ) : <div className="flex items-end"><p className="w-full rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">{category ? `Compte sélectionné : ${category}` : "Sélectionnez une sous-catégorie."}</p></div>}
              </div>
            </fieldset>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Numéro de série
              <input
                maxLength={120}
                value={serialNumber}
                onChange={(event) => setSerialNumber(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Date d’acquisition *
              <input
                required
                type="date"
                max={today || undefined}
                value={acquiredAt}
                onChange={(event) => {
                  const value = event.target.value;
                  setAcquiredAt(value);
                  if (value && inServiceAt && inServiceAt < value) setInServiceAt(value);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Date de mise en service *
              <input
                required
                type="date"
                min={acquiredAt || undefined}
                max={today || undefined}
                value={inServiceAt}
                onChange={(event) => setInServiceAt(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
              <span className="block text-xs font-normal text-slate-500">Début du calcul d’amortissement indicatif.</span>
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Coût d’acquisition *
              <input
                required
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
                required
                type="number"
                min="0"
                step="0.01"
                value={residualValue}
                onChange={(event) => setResidualValue(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Durée d’usage (mois) *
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
              Devise *
              <select
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              >
                <option value="CDF">CDF</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Affecté à
              <input
                maxLength={160}
                value={assignedTo}
                onChange={(event) => setAssignedTo(event.target.value)}
                placeholder="Nom du membre du cabinet"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700">
              Bureau / emplacement
              <input
                maxLength={160}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Ex. Bureau comptabilité"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
            </label>
            <label className="space-y-2 text-sm font-medium text-slate-700 sm:col-span-2">
              Notes
              <input
                maxLength={1000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              />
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
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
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
              <option value="">Tous les états</option>
              {["ACTIVE", "MAINTENANCE", "DISPOSED"].map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </select>
          </label>
        </div>
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">
            Chargement du patrimoine…
          </p>
        ) : visibleAssets.length ? (
          <ul className="divide-y divide-slate-100">
            {visibleAssets.map((asset) => (
              <li key={asset.id}>
                <article className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto] lg:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {asset.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {asset.assetNumber} · {asset.category}
                      {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {asset.assignedTo ?? "Non affecté"} ·{" "}
                      {asset.location ?? "Lieu non précisé"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">
                      Valeur d’acquisition
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-800">
                      {formatAmount(asset.acquisitionCost, asset.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">
                      Amortissement estimé
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-800">
                      {formatAmount(
                        asset.accumulatedDepreciation,
                        asset.currency,
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">
                      Valeur nette indicative
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {formatAmount(asset.netBookValue, asset.currency)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {statusLabel(asset.status)} · {asset.usefulLifeMonths}{" "}
                      mois
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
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
                      title="Historique"
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    >
                      <Clock3 className="h-4 w-4" />
                    </button>
                  </div>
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
                            </span>
                            <span>
                              {formatDate(movement.movementDate)}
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
                    <option key={option.value} value={option.value}>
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
              {["MAINTENANCE", "RETURN", "DISPOSAL"].includes(movementType) && (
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
    </div>
  );
}

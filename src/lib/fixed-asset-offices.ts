
type LocatedAsset = { location?: string | null };
export function assetOfficeKey(location: LocatedAsset["location"]): string {
  return (location ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");
}

export function groupAssetOffices(assets: readonly LocatedAsset[]) {
  const offices = new Map<string, { key: string; label: string; count: number }>();
  for (const asset of assets) {
    const key = assetOfficeKey(asset.location);
    const office = offices.get(key);
    if (office) office.count += 1;
    else offices.set(key, { key, label: key ? asset.location!.trim().replace(/\s+/g, " ") : "Emplacement non renseigné", count: 1 });
  }
  return [...offices.values()].sort((a, b) =>
    Number(!a.key) - Number(!b.key) || a.label.localeCompare(b.label, "fr", { numeric: true }),
  );
}

type CompanyNames = { legalName: string; tradeName: string | null };

function isCabinetTransparency(company: CompanyNames) {
  return [company.tradeName, company.legalName].some((name) => {
    const normalized = name?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';
    return /^cabinet transparency(?: ctrs)?(?: sarlu?)?$/.test(normalized);
  });
}

export function preferCabinetTransparency<T>(authorized: readonly T[], names: (item: T) => CompanyNames): readonly T[] {
  const index = authorized.findIndex((item) => isCabinetTransparency(names(item)));
  if (index <= 0) return authorized;
  return [authorized[index], ...authorized.slice(0, index), ...authorized.slice(index + 1)];
}

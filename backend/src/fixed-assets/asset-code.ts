type CompanyNames = { legalName: string; tradeName: string | null };

export function usesCtrsAssetCode(company: CompanyNames | null | undefined): boolean {
  return !!company && [company.tradeName, company.legalName].some(
    (name) => /^cabinet transparency(?: ctrs)?(?: sarlu?)?$/i.test(name?.trim().replace(/\s+/g, ' ') ?? ''),
  );
}

export function buildCtrsAssetCode(locationCode: string | null | undefined, category: string, quantity: number): string | undefined {
  const local = locationCode?.trim() ?? '';
  const account = category.trim().match(/^([0-9]+(?:\.[0-9]+)*)(?=\s+[-—]\s|$)/)?.[1];
  if (!/^\d{1,40}$/.test(local) || !account || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) return;
  const code = `CTRS/01/${local}/${account}/${String(quantity).padStart(2, '0')}`;
  return code.length <= 60 ? code : undefined;
}

export function isGeneratedCtrsAssetCode(code: string): boolean {
  return /^CTRS\/01\/\d+\/\d+(?:\.\d+)*\/\d+$/.test(code);
}

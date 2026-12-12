export type InvoiceTemplateSession = { companyId: string; token: string };

export function captureInvoiceTemplateSession(
  companyId: string,
  token: string | null,
): InvoiceTemplateSession | null {
  if (!companyId || !token) return null;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(encoded));
    if (
      !payload ||
      typeof payload !== "object" ||
      !("companyId" in payload) ||
      payload.companyId !== companyId
    ) return null;
    return { companyId, token };
  } catch {
    return null;
  }
}

export function isInvoiceTemplateSessionCurrent(
  scope: InvoiceTemplateSession,
  token: string | null,
): boolean {
  return scope.token === token;
}

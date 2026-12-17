import { usesCtrsAssetCode } from "@/lib/ctrs-asset-code";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer [A-Za-z0-9._-]+$/i.test(authorization)) {
    return Response.json({}, { status: 401, headers });
  }
  const api = (process.env.API_PROXY_TARGET?.trim() || "https://factura-rdc-api.onrender.com/api").replace(/\/+$/, "");
  try {
    const response = await fetch(api + "/company", {
      headers: { Authorization: authorization },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      return Response.json({}, { status: response.status === 401 || response.status === 403 ? response.status : 502, headers });
    }
    const company = await response.json();
    if (typeof company?.id !== "string" || !usesCtrsAssetCode(company)) {
      return Response.json({}, { status: 403, headers });
    }
    return Response.json({
      companyId: company.id,
      names: { administration: "RACHEL MWALUMBA", managingPartner: "SAMY LIGBAKELO MAYKPELE" },
    }, { headers });
  } catch {
    return Response.json({}, { status: 502, headers });
  }
}

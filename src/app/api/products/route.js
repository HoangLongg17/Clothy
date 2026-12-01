import { randomUUID } from "node:crypto";
import { parseCatalogQuery } from "@/lib/catalog-query.mjs";
import { searchCatalog } from "@/lib/server/catalog";

const headers = { "Cache-Control": "no-store" };

export async function GET(request) {
  const { filters, page, error } = parseCatalogQuery(new URL(request.url).searchParams);
  if (error) {
    return Response.json({ error: { code: "INVALID_FIELD", ...error }, requestId: randomUUID() }, { status: 400, headers });
  }
  try {
    return Response.json(await searchCatalog(filters, page), { headers });
  } catch (cause) {
    const requestId = randomUUID();
    console.error("Catalog query failed", requestId, cause.code);
    return Response.json({
      error: { code: "TEMPORARILY_UNAVAILABLE", message: "Chưa thể tải sản phẩm. Vui lòng thử lại." }, requestId,
    }, { status: 503, headers });
  }
}

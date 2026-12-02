import { randomUUID } from "node:crypto";
import { measurementHelp, parseMeasurementTenths } from "@/lib/size-chart.mjs";
import { getProduct, slugPattern } from "@/lib/server/catalog";
import { catalogDb } from "@/lib/server/firebase-admin";
import { sizeAdvice } from "@/lib/server/size-advice.mjs";

const headers = { "Cache-Control": "no-store" };

function problem(status, code, message, field) {
  const requestId = randomUUID();
  if (status === 503) console.error("Size advice unavailable", requestId, code);
  return Response.json({ error: { code, message, field }, requestId }, { status, headers });
}

function validSlug(value) {
  return typeof value === "string" && value.length <= 1500 && slugPattern.test(value);
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return problem(400, "INVALID_BODY", "Dữ liệu tư vấn phải là một đối tượng JSON.");
  }
  const { productId, measurementCm, colorCode } = body;
  if (!validSlug(productId)) return problem(400, "INVALID_FIELD", "Mã sản phẩm không hợp lệ.", "productId");
  const tenths = parseMeasurementTenths(measurementCm);
  if (tenths === null) return problem(400, "INVALID_FIELD", measurementHelp, "measurementCm");
  if (colorCode != null && !validSlug(colorCode)) return problem(400, "INVALID_FIELD", "Mã màu không hợp lệ.", "colorCode");

  try {
    // Use one snapshot for publication, chart and stock. Advice never reserves an item.
    const product = await catalogDb().runTransaction((tx) => getProduct(productId, tx), { readOnly: true });
    if (!product) return problem(404, "NOT_FOUND", "Không tìm thấy sản phẩm.");
    return Response.json({ ...sizeAdvice(product, tenths, colorCode), sizeChart: product.sizeChart }, { headers });
  } catch {
    return problem(503, "TEMPORARILY_UNAVAILABLE", "Chưa thể đọc bảng size và tồn kho. Bạn có thể thử lại.");
  }
}

import { randomUUID } from "node:crypto";
import { getProduct } from "@/lib/server/catalog";

const headers = { "Cache-Control": "no-store" };

export async function GET(_request, { params }) {
  const { slug } = await params;
  try {
    const product = await getProduct(slug);
    if (!product) return Response.json({
      error: { code: "NOT_FOUND", message: "Không tìm thấy sản phẩm." }, requestId: randomUUID(),
    }, { status: 404, headers });
    return Response.json(product, { headers });
  } catch (error) {
    const requestId = randomUUID();
    console.error("Product detail unavailable", requestId, error.code);
    return Response.json({
      error: { code: "TEMPORARILY_UNAVAILABLE", message: "Chưa thể tải sản phẩm. Vui lòng thử lại." }, requestId,
    }, { status: 503, headers });
  }
}

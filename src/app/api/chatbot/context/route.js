import { randomUUID } from "node:crypto";
import { SIZES } from "@/lib/catalog-query.mjs";
import { getListing } from "@/lib/server/catalog";
import { catalogDb } from "@/lib/server/firebase-admin";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const db = catalogDb();
    const [products, couponSnapshot] = await Promise.all([
      getListing(),
      db.collection("coupons").get(),
    ]);
    const visibleProducts = products.slice(0, 50);
    const chartRefs = Array.from(new Set(visibleProducts.map(({ brandId, categoryId }) => `${brandId}~${categoryId}`)))
      .map((id) => db.collection("sizeCharts").doc(id));
    const chartSnapshots = chartRefs.length ? await db.getAll(...chartRefs) : [];
    const charts = new Map(chartSnapshots.filter((chart) => chart.exists).map((chart) => [chart.id, chart.data()]));
    const now = Date.now();
    const coupons = couponSnapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .filter((coupon) => coupon.active &&
        (!coupon.startsAt || coupon.startsAt.toMillis() <= now) &&
        (!coupon.endsAt || coupon.endsAt.toMillis() > now) &&
        (coupon.maxUses == null || Number(coupon.usedCount || 0) < coupon.maxUses))
      .map(({ id, type, value, minSubtotal, maxDiscount, endsAt }) => ({
        code: id,
        type,
        value,
        minSubtotal: Number(minSubtotal || 0),
        maxDiscount: maxDiscount ?? null,
        endsAt: endsAt?.toDate ? endsAt.toDate().toISOString() : null,
      }));

    return Response.json({
      products: visibleProducts.map(({ id, name, category, brand, brandId, categoryId, priceVnd, description, soldOut, variants }) => {
        const chart = charts.get(`${brandId}~${categoryId}`);
        const rows = Array.isArray(chart?.rows) ? chart.rows
          .filter((row) => row && SIZES.includes(row.size) && Number.isFinite(row.minCm) &&
            Number.isFinite(row.maxCm) && row.minCm < row.maxCm)
          .sort((a, b) => a.minCm - b.minCm)
          .map(({ size, minCm, maxCm }) => ({ size, minCm, maxCm })) : [];
        return {
        id, name, category, brand, priceVnd, description, soldOut,
        stock: variants.reduce((total, variant) => total + variant.stock, 0),
        variants: variants.map(({ size, colorName, stock }) => ({ size, color: colorName, stock })),
        sizeChart: chart && ["CHEST", "WAIST"].includes(chart.measureType) ? {
          measureType: chart.measureType,
          instruction: typeof chart.instruction === "string" ? chart.instruction : "",
          rows,
        } : null,
      };
      }),
      coupons,
    }, { headers });
  } catch (cause) {
    const requestId = randomUUID();
    console.error("Chatbot context unavailable", requestId, cause.code);
    return Response.json({
      error: { code: "TEMPORARILY_UNAVAILABLE", message: "Chưa thể tải dữ liệu cửa hàng. Vui lòng thử lại." },
      requestId,
    }, { status: 503, headers });
  }
}

import { accountRoute } from "@/lib/server/private-http.js";
import { adjustVariantInventory } from "@/lib/server/admin-orders.js";

export async function POST(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, async (ctx, body) => {
    const result = await adjustVariantInventory(ctx, decodeURIComponent(id), body ?? {});
    return {
      adjustmentId: result.adjustmentId,
      variantId: result.variantId,
      stockBefore: result.beforeStock,
      stockAfter: result.stock,
      replayed: result.replayed,
    };
  });
}

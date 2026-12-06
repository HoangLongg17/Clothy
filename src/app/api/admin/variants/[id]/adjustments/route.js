import { accountRoute } from "@/lib/server/private-http.js";
import { adjustVariantInventory } from "@/lib/server/admin-orders.js";

export async function POST(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, (ctx, body) =>
    adjustVariantInventory(ctx, decodeURIComponent(id), body ?? {})
  );
}

import { accountRoute } from "@/lib/server/private-http.js";
import { applyAdminOrderAction } from "@/lib/server/admin-orders.js";

export async function POST(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, (ctx, body) =>
    applyAdminOrderAction(ctx, decodeURIComponent(id), body ?? {})
  );
}

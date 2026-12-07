import { accountRoute } from "@/lib/server/private-http.js";
import { getAdminOrderDetail } from "@/lib/server/admin-orders.js";

export async function GET(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, (ctx) => getAdminOrderDetail(ctx, decodeURIComponent(id)));
}

import { accountRoute } from "@/lib/server/private-http.js";
import { listAdminOrders } from "@/lib/server/admin-orders.js";

export function GET(request) {
  return accountRoute(request, true, (ctx) => listAdminOrders(ctx, request));
}

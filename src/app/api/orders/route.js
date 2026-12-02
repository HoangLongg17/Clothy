import { accountRoute } from "@/lib/server/private-http";
import { ordersFor } from "@/lib/server/customers";

export function GET(request) {
  return accountRoute(request, false, (ctx) => ordersFor(ctx, ctx.identity.uid, new URL(request.url).searchParams.get("cursor")));
}

import { accountRoute } from "@/lib/server/private-http.js";
import { getCheckoutKeyStatus } from "@/lib/server/orders.js";

export async function GET(request, { params }) {
  const { key } = await params;
  return accountRoute(request, false, (ctx) =>
    getCheckoutKeyStatus(ctx.identity.uid, decodeURIComponent(key))
  );
}
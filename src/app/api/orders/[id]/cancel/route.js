import { accountRoute } from "@/lib/server/private-http.js";
import { cancelCustomerOrder } from "@/lib/server/orders.js";

export async function POST(request, { params }) {
  const { id } = await params;
  return accountRoute(request, false, (ctx, body) =>
    cancelCustomerOrder(ctx.identity.uid, decodeURIComponent(id), body ?? {})
  );
}
// src/app/api/orders/[id]/route.js
import { accountRoute } from "@/lib/server/private-http.js";
import { getCustomerOrderDetail } from "@/lib/server/orders.js";

export async function GET(request, { params }) {
  const { id } = await params;
  return accountRoute(request, false, (ctx) =>
    getCustomerOrderDetail(ctx.identity.uid, decodeURIComponent(id))
  );
}
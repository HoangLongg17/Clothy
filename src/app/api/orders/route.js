import { accountRoute } from "@/lib/server/private-http";
import { plainFields } from "@/lib/account-fields.mjs";
import { ordersFor } from "@/lib/server/customers";
import { placeOrder } from "@/lib/server/checkout";

export function GET(request) {
  return accountRoute(request, false, (ctx) => ordersFor(ctx, ctx.identity.uid, new URL(request.url).searchParams.get("cursor")));
}

export async function POST(request) {
  return accountRoute(request, false, async (ctx, body) => {
    const input = plainFields(body, ["requestId", "shipTo", "paymentMethod", "discountCode"]);
    return placeOrder({
      uid: ctx.identity.uid,
      requestId: input.requestId,
      shipTo: input.shipTo,
      paymentMethod: input.paymentMethod,
      discountCode: input.discountCode || undefined,
    });
  });
}
// src/app/api/orders/route.js
import { accountRoute, jsonBody, privateResponse } from "@/lib/server/private-http.js";
import { createOrderAtomic, listCustomerOrders } from "@/lib/server/orders.js";

export function GET(request) {
  return accountRoute(request, false, (ctx) =>
    listCustomerOrders(ctx.identity.uid)
  );
}

export function POST(request) {
  let responseStatus = 201;
  return privateResponse(request, async (identity) => {
    const body = await jsonBody(request);
    const result = await createOrderAtomic(identity.uid, body ?? {});
    responseStatus = result?.idempotentReplay ? 200 : 201;
    return result?.body ?? result;
  }, () => responseStatus);
}
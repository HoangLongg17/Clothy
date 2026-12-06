// src/app/api/orders/route.js
import { accountRoute, jsonBody, privateResponse } from "@/lib/server/private-http.js";
import { createOrderAtomic, listCustomerOrders } from "@/lib/server/orders.js";

export function GET(request) {
  return accountRoute(request, false, (ctx) =>
    listCustomerOrders(ctx.identity.uid)
  );
}

export function POST(request) {
  return privateResponse(request, async (identity) => {
    const body = await jsonBody(request);
    const result = await createOrderAtomic(identity.uid, body ?? {});
    return result?.body ?? result;
  }, 201);
}
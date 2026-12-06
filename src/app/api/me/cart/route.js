// src/app/api/me/cart/route.js
import { accountRoute } from "@/lib/server/private-http.js";
import { getCart } from "@/lib/server/cart.js";

export function GET(request) {
  return accountRoute(request, false, (ctx) => getCart(ctx.identity.uid));
}
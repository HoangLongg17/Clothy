import { accountRoute } from "@/lib/server/private-http.js";
import { buildCheckoutQuote } from "@/lib/server/checkout-quote.js";

export function POST(request) {
  return accountRoute(request, false, (ctx, body) =>
    buildCheckoutQuote(ctx.identity.uid, body ?? {})
  );
}
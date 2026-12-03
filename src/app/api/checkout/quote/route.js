import { accountRoute } from "@/lib/server/private-http";
import { plainFields } from "@/lib/account-fields.mjs";
import { computeQuote } from "@/lib/server/checkout";

export async function POST(request) {
  return accountRoute(request, false, async (ctx, body) => {
    const input = plainFields(body, ["discountCode"]);
    const quote = await computeQuote({
      uid: ctx.identity.uid,
      discountCode: input.discountCode || undefined,
    });
    return quote;
  });
}
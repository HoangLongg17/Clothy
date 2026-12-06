import { accountRoute, jsonBody } from "@/lib/server/private-http.js";
import { removeCartLine, updateCartLine } from "@/lib/server/cart.js";

export async function PUT(request, { params }) {
  const { variantId } = await params;
  const body = await jsonBody(request);
  return accountRoute(request, false, (ctx) =>
    updateCartLine(ctx.identity.uid, decodeURIComponent(variantId), body)
  );
}

export async function DELETE(request, { params }) {
  const { variantId } = await params;
  const revFromQuery = new URL(request.url).searchParams.get("cartRevision");
  let body = { cartRevision: revFromQuery };
  if (request.headers.get("content-type")?.includes("application/json")) {
    body = await jsonBody(request);
  }
  return accountRoute(request, false, (ctx) =>
    removeCartLine(ctx.identity.uid, decodeURIComponent(variantId), body)
  );
}
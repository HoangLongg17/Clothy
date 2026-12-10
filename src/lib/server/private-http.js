import "server-only";
import { randomUUID } from "node:crypto";
import { Problem } from "../account-fields.mjs";
import { verifyIdentity, withAccount } from "./accounts.js";

export async function jsonBody(request) {
  try { return await request.json(); }
  catch { throw new Problem(400, "INVALID_FIELD", "Nội dung JSON không hợp lệ."); }
}

export async function identityResponse(request, work, status = 200) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
  try {
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") || "")?.[1];
    const identity = await verifyIdentity(token);
    const result = await work(identity);
    const responseStatus = typeof status === "function" ? status(result) : status;
    return Response.json(result, { status: responseStatus, headers });
  } catch (error) {
    const requestId = randomUUID();
    const known = error instanceof Problem;
    const status = known ? error.status : 503;
    const code = known ? error.code : "TEMPORARILY_UNAVAILABLE";
    if (!known) console.error("private-api", { requestId, code: String(error.code ?? "UNKNOWN"), status });
    return Response.json({ error: { code, message: known ? error.message : "Dịch vụ tạm thời gián đoạn. Vui lòng thử lại.",
      ...(known && error.field ? { field: error.field } : {}) }, requestId }, { status, headers });
  }
}

// Callers that manage their own transactions (including order creation) still
// need the shared access check. Never run those side effects in a retryable tx.
export function privateResponse(request, work, status = 200) {
  return identityResponse(request, async (identity) => {
    await withAccount(identity, false, () => true);
    return work(identity);
  }, status);
}

export function accountRoute(request, admin, work, status = 200) {
  return identityResponse(request, async (identity) => {
    // Parse a request body only once. Firestore may retry the callback.
    const body = ["POST", "PATCH"].includes(request.method) ? await jsonBody(request) : undefined;
    return withAccount(identity, admin, (ctx) => work(ctx, body));
  }, status);
}

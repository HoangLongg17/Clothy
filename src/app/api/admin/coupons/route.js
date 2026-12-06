// src/app/api/admin/coupons/route.js
import { accountRoute } from "@/lib/server/private-http.js";
import { createCouponAdmin, listCouponsAdmin } from "@/lib/server/coupons.js";

export function GET(request) {
  return accountRoute(request, true, async () => ({
    items: await listCouponsAdmin(),
  }));
}

export function POST(request) {
  return accountRoute(request, true, (_ctx, body) =>
    createCouponAdmin(body ?? {}), 201
  );
}
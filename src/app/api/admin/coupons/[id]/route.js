// src/app/api/admin/coupons/[id]/route.js
import { accountRoute } from "@/lib/server/private-http.js";
import { getCouponByCode, updateCouponAdmin } from "@/lib/server/coupons.js";
import { Problem } from "@/lib/account-fields.mjs";

export async function GET(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, async () => {
    const coupon = await getCouponByCode(decodeURIComponent(id));
    if (!coupon) throw new Problem(404, "NOT_FOUND", "Không tìm thấy mã giảm giá.");
    return coupon;
  });
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  return accountRoute(request, true, (_ctx, body) =>
    updateCouponAdmin(decodeURIComponent(id), body ?? {})
  );
}
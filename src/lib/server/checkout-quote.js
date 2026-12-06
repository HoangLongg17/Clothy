// src/lib/server/checkout-quote.js
import "server-only";
import { getCart } from "./cart.js";
import { getCouponByCode } from "./coupons.js";
import { Problem } from "@/lib/account-fields.mjs";
import {
  calculateOrderTotals,
  normalizeCouponCode,
  validateCouponFormat,
} from "@/lib/pricing.mjs";

export async function buildCheckoutQuote(uid, { cartRevision, couponCode } = {}) {
  const cart = await getCart(uid);

  if (cartRevision !== undefined && cartRevision !== null) {
    const rev = Number(cartRevision);
    if (!Number.isInteger(rev) || rev !== cart.cartRevision) {
      throw new Problem(409, "CART_CHANGED", "Giỏ hàng đã thay đổi. Vui lòng kiểm tra lại số lượng và đơn giá.");
    }
  }

  if (cart.items.length === 0) {
    throw new Problem(422, "EMPTY_CART", "Giỏ hàng đang trống. Vui lòng chọn sản phẩm trước.");
  }

  if (cart.hasIssues) {
    throw new Problem(409, "CART_ISSUES", "Một số sản phẩm trong giỏ đã thay đổi giá hoặc hết tồn. Vui lòng xử lý trước.");
  }

  const normalizedCode = normalizeCouponCode(couponCode);
  let couponDoc = null;
  let couponFeedback = null;

  if (normalizedCode) {
    const formatErr = validateCouponFormat(normalizedCode);
    if (formatErr) {
      throw new Problem(422, formatErr.code, formatErr.message, formatErr.field);
    }
    couponDoc = await getCouponByCode(normalizedCode);
    if (!couponDoc) {
      throw new Problem(422, "COUPON_INVALID", `Mã giảm giá "${normalizedCode}" không tồn tại.`, "couponCode");
    }
  }

  const totals = calculateOrderTotals({
    items: cart.items,
    coupon: couponDoc,
    nowMs: Date.now(),
  });

  if (normalizedCode && totals.couponResult && !totals.couponResult.valid) {
    throw new Problem(422, totals.couponResult.code, totals.couponResult.message, "couponCode");
  }

  if (totals.couponResult?.valid) {
    couponFeedback = {
      code: totals.couponResult.snapshot.code,
      type: totals.couponResult.snapshot.type,
      value: totals.couponResult.snapshot.value,
      maxDiscount: totals.couponResult.snapshot.maxDiscount,
      discountAmount: totals.discount,
      message: `Đã áp dụng ${totals.couponResult.snapshot.code} · Giảm ${totals.discount.toLocaleString("vi-VN")} ₫.`,
    };
  }

  return {
    cartRevision: cart.cartRevision,
    items: cart.items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    shippingFee: totals.shippingFee,
    grandTotal: totals.grandTotal,
    coupon: couponFeedback,
  };
}
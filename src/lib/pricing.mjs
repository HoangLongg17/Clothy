// src/lib/pricing.mjs
export const SHIPPING_FEE_VND = 25000;
export const MAX_ITEM_QUANTITY = 10;
export const MAX_CART_LINES = 20;

export function normalizeCouponCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase();
}

export function validateCouponFormat(raw) {
  const code = normalizeCouponCode(raw);
  if (!code) return null;
  if (!/^[A-Z0-9]{3,20}$/.test(code)) {
    return {
      code: "COUPON_INVALID",
      message: "Mã giảm giá gồm 3–20 ký tự chữ in hoa A–Z và số 0–9.",
      field: "couponCode",
    };
  }
  return null;
}

function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? null : parsed;
}

export function evaluateCoupon(coupon, subtotal, nowMs = Date.now()) {
  if (!coupon) {
    return { valid: false, code: "COUPON_INVALID", message: "Mã giảm giá không tồn tại." };
  }
  if (!coupon.active) {
    return { valid: false, code: "COUPON_INVALID", message: "Mã giảm giá hiện đang tạm ngừng áp dụng." };
  }
  const startsAt = toMillis(coupon.startsAt);
  const endsAt = toMillis(coupon.endsAt);
  if (startsAt !== null && nowMs < startsAt) {
    return { valid: false, code: "COUPON_INVALID", message: "Mã giảm giá chưa đến thời gian áp dụng." };
  }
  if (endsAt !== null && nowMs >= endsAt) {
    return { valid: false, code: "COUPON_INVALID", message: "Mã giảm giá đã hết hạn sử dụng." };
  }
  const maxUses = coupon.maxUses ?? null;
  const usedCount = Number(coupon.usedCount || 0);
  if (maxUses !== null && usedCount >= maxUses) {
    return { valid: false, code: "COUPON_INVALID", message: "Mã giảm giá đã hết lượt sử dụng." };
  }
  const minSubtotal = Number(coupon.minSubtotal || 0);
  if (subtotal < minSubtotal) {
    const missing = minSubtotal - subtotal;
    return {
      valid: false,
      code: "COUPON_INVALID",
      message: `Đơn hàng cần tối thiểu ${minSubtotal.toLocaleString("vi-VN")} ₫ để áp dụng mã ${coupon.id} (còn thiếu ${missing.toLocaleString("vi-VN")} ₫).`,
    };
  }

  let rawDiscount = 0;
  if (coupon.type === "FIXED") {
    rawDiscount = Math.trunc(Number(coupon.value || 0));
  } else if (coupon.type === "PERCENT") {
    rawDiscount = Math.floor((subtotal * Math.trunc(Number(coupon.value || 0))) / 100);
    const maxDiscount = coupon.maxDiscount ?? null;
    if (maxDiscount !== null && rawDiscount > maxDiscount) {
      rawDiscount = Math.trunc(Number(maxDiscount));
    }
  }

  const discount = Math.max(0, Math.min(subtotal, rawDiscount));
  return {
    valid: true,
    discount,
    snapshot: {
      code: coupon.id,
      type: coupon.type,
      value: Number(coupon.value),
      maxDiscount: coupon.maxDiscount ?? null,
      discountAmount: discount,
    },
  };
}

export function calculateOrderTotals({ items, coupon = null, nowMs = Date.now() }) {
  let subtotal = 0;
  for (const item of items) {
    const lineTotal = Math.trunc(item.unitPrice) * Math.trunc(item.quantity);
    if (!Number.isSafeInteger(lineTotal) || lineTotal < 0) {
      throw new Error("INVALID_LINE_TOTAL");
    }
    subtotal += lineTotal;
  }

  let discount = 0;
  let couponResult = null;
  if (coupon) {
    couponResult = evaluateCoupon(coupon, subtotal, nowMs);
    if (couponResult.valid) {
      discount = couponResult.discount;
    }
  }

  const shippingFee = items.length > 0 ? SHIPPING_FEE_VND : 0;
  const grandTotal = subtotal - discount + shippingFee;

  if (!Number.isSafeInteger(grandTotal) || grandTotal < 0) {
    throw new Error("INVALID_GRAND_TOTAL");
  }

  return {
    subtotal,
    discount,
    shippingFee,
    grandTotal,
    couponResult,
  };
}
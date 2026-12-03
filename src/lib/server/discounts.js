import "server-only";
import { catalogDb } from "./firebase-admin.js";
import { Problem, invalid, textField } from "../account-fields.mjs";

// Phí giao hàng cố định theo đặc tả SRS (luôn áp, kể cả khi tiền giảm bằng tạm tính).
export const SHIPPING_FEE = 25000;

export function shippingFee() {
  return SHIPPING_FEE;
}

export function normalizeCode(code) {
  if (typeof code !== "string") invalid("discountCode", "Mã giảm giá phải là chuỗi.");
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) invalid("discountCode", "Mã giảm giá không được để trống.");
  return trimmed;
}

// Lấy mã giảm giá từ collection coupons/{code}.
// Trả về null nếu không tồn tại, chưa kích hoạt, chưa đến thời gian,
// đã hết hạn hoặc đã đạt giới hạn sử dụng tối đa.
export async function getCoupon(code) {
  const normalized = normalizeCode(code);
  const db = catalogDb();
  const snap = await db.collection("coupons").doc(normalized).get();
  if (!snap.exists) return null;
  const d = snap.data() || {};
  const now = Date.now();
  if (d.active === false) return null;
  if (d.startsAt?.toMillis?.() && d.startsAt.toMillis() > now) return null;
  if (d.endsAt?.toMillis?.() && d.endsAt.toMillis() <= now) return null;
  if (d.maxUses != null && (d.usedCount ?? 0) >= d.maxUses) return null;
  return { code: normalized, ...d };
}

// Kiểm tra điều kiện đơn tối thiểu của mã giảm giá.
export function validateCouponEligibility(coupon, subtotal) {
  if (!coupon) return;
  if (coupon.minSubtotal != null && subtotal < coupon.minSubtotal) {
    throw new Problem(
      400,
      "COUPON_MIN_SUBTOTAL",
      `Mã giảm giá chỉ áp dụng cho đơn hàng từ ${coupon.minSubtotal.toLocaleString("vi-VN")}đ.`
    );
  }
}

// Áp mã giảm giá vào tiền hàng (subtotal). Trả về số tiền giảm và mã đã áp.
export function applyDiscount(subtotal, coupon) {
  if (!coupon) return { discount: 0, discountCode: null };
  let amount = 0;
  if (coupon.type === "PERCENT") {
    amount = Math.floor((subtotal * Number(coupon.value || 0)) / 100);
    if (coupon.maxDiscount != null) amount = Math.min(amount, Number(coupon.maxDiscount));
  } else if (coupon.type === "FIXED") {
    amount = Math.min(Number(coupon.value || 0), subtotal);
  } else {
    throw new Problem(400, "COUPON_INVALID", "Loại giảm giá không được hỗ trợ.");
  }
  if (amount < 0) amount = 0;
  if (amount > subtotal) amount = subtotal;
  return { discount: amount, discountCode: coupon.code };
}

// Validate thông tin người nhận giao hàng.
export function validateShipTo(shipTo) {
  if (!shipTo || typeof shipTo !== "object" || Array.isArray(shipTo)) {
    invalid("shipTo", "Cần gửi thông tin giao hàng.");
  }
  const name = textField(shipTo.recipientName ?? shipTo.name, "shipTo.recipientName", 2, 80, "Họ tên người nhận");
  const phone = textField(shipTo.phone, "shipTo.phone", 10, 10, "Số điện thoại");
  if (!/^0\d{9}$/.test(phone)) invalid("shipTo.phone", "Điện thoại gồm 10 chữ số, bắt đầu bằng 0.");
  const address = textField(shipTo.address, "shipTo.address", 10, 250, "Địa chỉ giao hàng");
  return { recipientName: name, phone, address };
}

// Idempotency key: chỉ cho phép chữ, số, gạch dưới, gạch ngang, tối đa 64 ký tự.
export function validateCheckoutKey(key) {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(key)) {
    invalid("checkoutKey", "Mã xác nhận đơn hàng không hợp lệ.");
  }
  return key;
}
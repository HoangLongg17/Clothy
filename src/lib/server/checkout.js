import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { randomUUID, createHash } from "node:crypto";
import { catalogDb } from "./firebase-admin.js";
import { Problem } from "../account-fields.mjs";
import { getCartItems } from "./product-cart.js";
import {
  getCoupon,
  applyDiscount,
  validateCouponEligibility,
  shippingFee,
  validateShipTo,
  validateCheckoutKey,
} from "./discounts.js";

const iso = (stamp) => stamp?.toDate?.().toISOString() || (typeof stamp === "string" ? stamp : null);
const SHIPPING_FEE = 25000;

function orderLine(item) {
  const variant = item.variant;
  const product = item.product;
  const quantity = Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  const unitPrice = Number.isSafeInteger(item.priceSeenVnd) && item.priceSeenVnd > 0
    ? item.priceSeenVnd
    : (product && Number.isSafeInteger(product.priceVnd) ? product.priceVnd : 0);
  return {
    variantId: item.variantId,
    productId: item.productId,
    name: product?.name ?? "Sản phẩm",
    size: variant ? variant.size : null,
    colorName: variant ? (variant.colorName || variant.colorCode || null) : null,
    quantity,
    unitPrice,
    lineTotal: unitPrice * quantity,
  };
}

function requestHash(payload) {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function computeQuote({ uid, discountCode }) {
  const { items } = await getCartItems(uid);
  const lines = items.filter((i) => i.product);
  if (!lines.length) throw new Problem(400, "EMPTY_CART", "Giỏ hàng đang trống.");

  let subtotal = 0;
  for (const it of lines) subtotal += orderLine(it).lineTotal;

  let coupon = null;
  if (discountCode) {
    coupon = await getCoupon(discountCode);
    if (!coupon) throw new Problem(400, "COUPON_INVALID", "Mã giảm giá không hợp lệ hoặc đã hết hạn.");
    validateCouponEligibility(coupon, subtotal);
  }

  const { discount: discountAmount, discountCode: appliedCode } = applyDiscount(subtotal, coupon);
  const shipping = shippingFee();
  const total = Math.max(0, subtotal - discountAmount + shipping);

  return {
    subtotal,
    discount: discountAmount,
    discountCode: appliedCode,
    shipping,
    total,
    items: lines.map(orderLine),
  };
}

export async function placeOrder({ uid, requestId, shipTo, paymentMethod, discountCode }) {
  const validatedKey = validateCheckoutKey(requestId);
  const address = validateShipTo(shipTo);

  if (!["COD", "BANK_SIM"].includes(paymentMethod)) {
    throw new Problem(400, "INVALID_PAYMENT", "Phương thức thanh toán không hợp lệ.");
  }

  const db = catalogDb();
  const orderId = randomUUID();
  const now = FieldValue.serverTimestamp();
  const itemTimestamp = Timestamp.now();
  const hash = requestHash({ shipTo: address, paymentMethod, discountCode });

  // 1. Đọc giỏ hàng và coupon TRƯỚC khi mở transaction để tránh nghẽn kết nối REST
  const { items } = await getCartItems(uid);
  const lines = items.filter((i) => i.product);
  if (!lines.length) throw new Problem(400, "EMPTY_CART", "Giỏ hàng đang trống.");

  let subtotal = 0;
  for (const it of lines) subtotal += orderLine(it).lineTotal;

  let couponDoc = null;
  if (discountCode) {
    couponDoc = await getCoupon(discountCode);
    if (!couponDoc) throw new Problem(400, "COUPON_INVALID", "Mã giảm giá không hợp lệ hoặc đã hết hạn.");
    validateCouponEligibility(couponDoc, subtotal);
  }

  const { discount: discountAmount, discountCode: appliedCode } = applyDiscount(subtotal, couponDoc);
  const shipping = SHIPPING_FEE;
  const total = Math.max(0, subtotal - discountAmount + shipping);

  return db.runTransaction(async (tx) => {
    // 2. TOÀN BỘ LỆNH ĐỌC TRONG TRANSACTION (tx.get)
    const keyRef = db.collection("users").doc(uid).collection("checkoutKeys").doc(validatedKey);
    const keySnap = await tx.get(keyRef);
    if (keySnap.exists) {
      const existing = keySnap.data();
      if (existing.requestHash === hash) {
        const orderSnap = await tx.get(db.collection("orders").doc(existing.orderId));
        if (orderSnap.exists) return serializeOrder(orderSnap);
      }
      throw new Problem(409, "KEY_REUSED", "Mã yêu cầu đã được sử dụng với nội dung khác.");
    }

    const [productSnaps, variantSnaps, cartItemSnaps] = await Promise.all([
      Promise.all(lines.map((it) => tx.get(db.collection("products").doc(it.productId)))),
      Promise.all(lines.map((it) => tx.get(db.collection("variants").doc(it.variantId)))),
      Promise.all(lines.map((it) => tx.get(db.collection("users").doc(uid).collection("cart").doc(it.variantId)))),
    ]);

    lines.forEach((it, idx) => {
      const productSnap = productSnaps[idx];
      if (!productSnap.exists || productSnap.get("status") !== "ACTIVE") {
        throw new Problem(400, "PRODUCT_INACTIVE", `Sản phẩm ${it.product?.name || ""} không còn hoạt động.`);
      }
      const variantSnap = variantSnaps[idx];
      if (!variantSnap.exists || variantSnap.get("active") !== true) {
        throw new Problem(400, "VARIANT_INACTIVE", `Biến thể ${it.product?.name || ""} không còn hoạt động.`);
      }
      const stock = variantSnap.get("stock");
      if (!Number.isSafeInteger(stock) || stock < it.quantity) {
        throw new Problem(400, "OUT_OF_STOCK", `Sản phẩm ${it.product?.name || ""} chỉ còn ${stock ?? 0} chiếc.`);
      }
    });

    // 3. TOÀN BỘ LỆNH GHI (tx.set, tx.create, tx.update, tx.delete)
    tx.set(keyRef, {
      uid,
      orderId,
      requestHash: hash,
      createdAt: now,
    });

    const paymentStatus = paymentMethod === "COD" ? "COD_DUE" : "SIM_PENDING";
    const orderData = {
      uid,
      orderStatus: "PENDING",
      paymentMethod,
      paymentStatus,
      paymentRef: paymentMethod === "BANK_SIM" ? `DEMO-${orderId}` : null,
      subtotal,
      discount: discountAmount,
      discountCode: appliedCode || null,
      shipping,
      grandTotal: total,
      shipTo: { ...address, createdAt: now },
      items: lines.map((it) => ({ ...orderLine(it), createdAt: itemTimestamp })),
      createdAt: now,
      updatedAt: now,
    };

    tx.create(db.collection("orders").doc(orderId), orderData);
    tx.create(db.collection("orders").doc(orderId).collection("events").doc(), {
      type: "CREATE_ORDER",
      createdAt: now,
    });

    lines.forEach((it, idx) => {
      tx.update(variantSnaps[idx].ref, { stock: FieldValue.increment(-it.quantity) });
      if (cartItemSnaps[idx].exists) tx.delete(cartItemSnaps[idx].ref);
    });

    if (couponDoc) {
      tx.update(db.collection("coupons").doc(couponDoc.code), {
        usedCount: FieldValue.increment(1),
        updatedAt: now,
      });
    }

    tx.set(
      db.collection("users").doc(uid),
      { cartRevision: FieldValue.increment(1), updatedAt: now },
      { merge: true }
    );

    return serializeOrder({
      id: orderId,
      data: () => ({
        ...orderData,
        createdAt: itemTimestamp,
        updatedAt: itemTimestamp,
      }),
    });
  });
}

function serializeOrder(snap) {
  const d = typeof snap.data === "function" ? snap.data() || {} : snap;
  return {
    id: snap.id,
    orderId: snap.id,
    uid: d.uid,
    orderStatus: d.orderStatus,
    paymentMethod: d.paymentMethod,
    paymentStatus: d.paymentStatus,
    paymentRef: d.paymentRef || null,
    subtotal: d.subtotal ?? 0,
    discount: d.discount ?? 0,
    discountCode: d.discountCode || null,
    shipping: d.shipping ?? 0,
    grandTotal: d.grandTotal ?? 0,
    shipTo: d.shipTo || {},
    items: (d.items || []).map((i) => ({
      variantId: i.variantId,
      productId: i.productId,
      name: i.name,
      size: i.size,
      colorName: i.colorName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
    })),
    createdAt: iso(d.createdAt),
    updatedAt: iso(d.updatedAt),
  };
}
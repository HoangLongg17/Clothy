// src/lib/server/orders.js
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { catalogDb } from "./firebase-admin.js";
import { plainFields, Problem } from "@/lib/account-fields.mjs";
import {
  calculateOrderTotals,
  MAX_ITEM_QUANTITY,
  normalizeCouponCode,
  validateCouponFormat,
} from "@/lib/pricing.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function computeRequestHash(uid, payload) {
  const canonical = JSON.stringify({
    uid,
    cartRevision: Number(payload.cartRevision),
    paymentMethod: payload.paymentMethod,
    couponCode: normalizeCouponCode(payload.couponCode || ""),
    shipTo: {
      recipientName: String(payload.shipTo?.recipientName || "").trim(),
      phone: String(payload.shipTo?.phone || "").trim(),
      address: String(payload.shipTo?.address || "").trim(),
    },
    expected: {
      items: [...(payload.expected?.items || [])]
        .map((i) => ({
          variantId: String(i.variantId),
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          lineTotal: Number(i.lineTotal),
        }))
        .sort((a, b) => a.variantId.localeCompare(b.variantId)),
      subtotal: Number(payload.expected?.subtotal),
      discount: Number(payload.expected?.discount),
      shippingFee: Number(payload.expected?.shippingFee),
      grandTotal: Number(payload.expected?.grandTotal),
    },
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function validateShipTo(shipTo) {
  if (!shipTo || typeof shipTo !== "object") {
    throw new Problem(400, "INVALID_FIELD", "Thiếu thông tin người nhận.", "shipTo");
  }
  const recipientName = String(shipTo.recipientName || "").trim();
  const phone = String(shipTo.phone || "").trim();
  const address = String(shipTo.address || "").trim();

  if (recipientName.length < 2 || recipientName.length > 80) {
    throw new Problem(400, "INVALID_FIELD", "Họ tên người nhận phải từ 2 đến 80 ký tự.", "recipientName");
  }
  if (!/^0\d{9}$/.test(phone)) {
    throw new Problem(400, "INVALID_FIELD", "Số điện thoại gồm 10 chữ số và bắt đầu bằng 0.", "phone");
  }
  if (address.length < 10 || address.length > 250) {
    throw new Problem(400, "INVALID_FIELD", "Địa chỉ giao hàng phải từ 10 đến 250 ký tự.", "address");
  }
  return { recipientName, phone, address };
}

function generateOrderCode() {
  const suffix = randomBytes(6).toString("hex").toUpperCase();
  return `CL${Date.now().toString().slice(-4)}${suffix}`;
}

function isoOrNull(val) {
  if (!val) return null;
  if (typeof val.toDate === "function") return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function sanitizeEventForCustomer(doc) {
  const d = doc.data();
  return {
    id: doc.id,
    action: d.action,
    fromOrderStatus: d.fromOrderStatus ?? null,
    toOrderStatus: d.toOrderStatus ?? null,
    fromPaymentStatus: d.fromPaymentStatus ?? null,
    toPaymentStatus: d.toPaymentStatus ?? null,
    reason: d.reason || null,
    createdAt: isoOrNull(d.createdAt),
  };
}

function formatOrderSummary(doc) {
  const d = doc.data();
  return {
    id: doc.id,
    orderCode: d.orderCode || doc.id,
    orderStatus: d.orderStatus,
    paymentMethod: d.paymentMethod,
    paymentStatus: d.paymentStatus,
    paymentRef: d.paymentRef || null,
    grandTotal: Number(d.grandTotal || 0),
    createdAt: isoOrNull(d.createdAt),
    updatedAt: isoOrNull(d.updatedAt),
  };
}

export async function createOrderAtomic(uid, body = {}) {
  const requestId = String(body.requestId || "").trim();
  if (!UUID_RE.test(requestId)) {
    throw new Problem(400, "INVALID_FIELD", "Khóa xác nhận đơn hàng không hợp lệ.", "requestId");
  }

  const expectedRev = Number(body.cartRevision);
  if (!Number.isInteger(expectedRev) || expectedRev < 0) {
    throw new Problem(400, "INVALID_FIELD", "Phiên bản giỏ hàng không hợp lệ.", "cartRevision");
  }

  const paymentMethod = body.paymentMethod;
  if (!["COD", "BANK_SIM"].includes(paymentMethod)) {
    throw new Problem(400, "INVALID_FIELD", "Phương thức thanh toán không hợp lệ.", "paymentMethod");
  }

  const shipTo = validateShipTo(body.shipTo);
  const couponCode = normalizeCouponCode(body.couponCode || "");
  if (couponCode) {
    const fmtErr = validateCouponFormat(couponCode);
    if (fmtErr) {
      throw new Problem(422, fmtErr.code, fmtErr.message, fmtErr.field);
    }
  }

  const expected = body.expected;
  if (
    !expected ||
    typeof expected !== "object" ||
    Array.isArray(expected) ||
    !Array.isArray(expected.items) ||
    expected.items.length === 0 ||
    expected.items.some((item) => !item || typeof item !== "object" || Array.isArray(item))
  ) {
    throw new Problem(400, "INVALID_FIELD", "Thiếu dữ liệu dòng hàng đã xem trước.", "expected.items");
  }

  const requestHash = computeRequestHash(uid, body);
  const db = catalogDb();
  const userRef = db.doc(`users/${uid}`);
  const keyRef = userRef.collection("checkoutKeys").doc(requestId);
  const candidateOrderId = generateOrderCode();
  const orderRef = db.doc(`orders/${candidateOrderId}`);
  const couponRef = couponCode ? db.doc(`coupons/${couponCode}`) : null;

  let outcome = null;

  await db.runTransaction(async (tx) => {
    const [userSnap, keySnap, cartSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(keyRef),
      tx.get(userRef.collection("cart")),
    ]);

    if (!userSnap.exists) {
      throw new Problem(404, "NOT_FOUND", "Không tìm thấy hồ sơ khách hàng.");
    }
    const userData = userSnap.data();
    if (userData.status === "LOCKED") {
      throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa.");
    }

    if (keySnap.exists) {
      const keyData = keySnap.data();
      if (keyData.requestHash !== requestHash) {
        throw new Problem(409, "KEY_REUSED", "Khóa xác nhận đã được dùng cho nội dung đơn khác.");
      }
      const existingOrderSnap = await tx.get(db.doc(`orders/${keyData.orderId}`));
      if (existingOrderSnap.exists) {
        const ord = existingOrderSnap.data();
        outcome = {
          idempotentReplay: true,
          body: {
            orderId: existingOrderSnap.id,
            orderStatus: ord.orderStatus,
            paymentMethod: ord.paymentMethod,
            paymentStatus: ord.paymentStatus,
            paymentRef: ord.paymentRef || null,
            grandTotal: Number(ord.grandTotal),
          },
        };
        return;
      }
    }

    const currentRev = Number(userData.cartRevision || 0);
    if (currentRev !== expectedRev) {
      throw new Problem(409, "CART_CHANGED", "Giỏ hàng đã thay đổi. Vui lòng xem lại bản giá mới.");
    }

    if (cartSnap.empty) {
      throw new Problem(422, "EMPTY_CART", "Giỏ hàng đang trống.");
    }

    const cartDocs = cartSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const variantIds = [...new Set(cartDocs.map((c) => c.variantId || c.id))];
    const preProductIds = [...new Set(cartDocs.map((c) => c.productId).filter(Boolean))];

    const initialRefs = [
      ...variantIds.map((vid) => db.doc(`variants/${vid}`)),
      ...preProductIds.map((pid) => db.doc(`products/${pid}`)),
      ...(couponRef ? [couponRef] : []),
    ];
    const initialSnaps = initialRefs.length > 0 ? await tx.getAll(...initialRefs) : [];

    const variantMap = new Map();
    const productMap = new Map();
    let couponSnap = null;

    for (const snap of initialSnaps) {
      if (!snap.exists) continue;
      const col = snap.ref.parent.id;
      if (col === "variants") variantMap.set(snap.id, snap.data());
      else if (col === "products") productMap.set(snap.id, snap.data());
      else if (col === "coupons") couponSnap = snap;
    }

    const missingProductIds = [
      ...new Set(
        cartDocs
          .map((c) => c.productId || variantMap.get(c.variantId || c.id)?.productId)
          .filter((pid) => pid && !productMap.has(pid))
      ),
    ];
    if (missingProductIds.length > 0) {
      const extraProds = await tx.getAll(...missingProductIds.map((pid) => db.doc(`products/${pid}`)));
      for (const ps of extraProds) {
        if (ps.exists) productMap.set(ps.id, ps.data());
      }
    }

    const brandIds = [...new Set([...productMap.values()].map((p) => p.brandId).filter(Boolean))];
    const categoryIds = [...new Set([...productMap.values()].map((p) => p.categoryId).filter(Boolean))];
    const metaRefs = [
      ...brandIds.map((bid) => db.doc(`brands/${bid}`)),
      ...categoryIds.map((cid) => db.doc(`categories/${cid}`)),
    ];
    const metaSnaps = metaRefs.length > 0 ? await tx.getAll(...metaRefs) : [];

    const activeBrands = new Set();
    const activeCategories = new Set();
    for (const snap of metaSnaps) {
      if (!snap.exists || !snap.data().active) continue;
      if (snap.ref.parent.id === "brands") activeBrands.add(snap.id);
      else if (snap.ref.parent.id === "categories") activeCategories.add(snap.id);
    }

    const snapshotItems = [];
    const stockUpdates = [];

    for (const line of cartDocs) {
      const variantId = line.variantId || line.id;
      const variant = variantMap.get(variantId);
      const product = productMap.get(line.productId || variant?.productId);
      const qty = Number(line.quantity || 0);

      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QUANTITY) {
        throw new Problem(409, "CART_CHANGED", "Số lượng trong giỏ không hợp lệ.");
      }
      if (!variant || !variant.active) {
        throw new Problem(409, "UNAVAILABLE", "Một phân loại trong giỏ đã ngừng bán.");
      }
      if (!product || product.status !== "ACTIVE") {
        throw new Problem(409, "UNAVAILABLE", "Một sản phẩm trong giỏ đã ẩn hoặc ngừng bán.");
      }
      if (!activeBrands.has(product.brandId) || !activeCategories.has(product.categoryId)) {
        throw new Problem(409, "UNAVAILABLE", "Danh mục hoặc thương hiệu của sản phẩm đã ngừng hoạt động.");
      }

      const currentStock = Number(variant.stock || 0);
      if (currentStock < qty) {
        throw new Problem(
          409,
          "STOCK_CHANGED",
          `Sản phẩm "${product.name}" (${variant.size}/${variant.colorName}) chỉ còn ${currentStock} chiếc.`
        );
      }

      const unitPrice = Number(product.priceVnd);
      const lineTotal = unitPrice * qty;

      snapshotItems.push({
        productId: variant.productId,
        variantId,
        productName: product.name,
        size: variant.size,
        colorCode: variant.colorCode,
        colorName: variant.colorName,
        unitPrice,
        quantity: qty,
        lineTotal,
      });

      stockUpdates.push({
        ref: db.doc(`variants/${variantId}`),
        nextStock: currentStock - qty,
      });
    }

    snapshotItems.sort((a, b) => a.variantId.localeCompare(b.variantId));

    let couponEntity = null;
    if (couponCode) {
      if (!couponSnap || !couponSnap.exists) {
        throw new Problem(422, "COUPON_INVALID", `Mã giảm giá "${couponCode}" không tồn tại.`, "couponCode");
      }
      couponEntity = { id: couponSnap.id, ...couponSnap.data() };
    }

    const totals = calculateOrderTotals({
      items: snapshotItems,
      coupon: couponEntity,
      nowMs: Date.now(),
    });

    if (couponCode && (!totals.couponResult || !totals.couponResult.valid)) {
      throw new Problem(
        422,
        totals.couponResult?.code || "COUPON_INVALID",
        totals.couponResult?.message || "Mã giảm giá không đạt điều kiện áp dụng.",
        "couponCode"
      );
    }

    // Đối chiếu các số tiền đã xem trước (BR-12 / FR-27)
    const expSub = Number(expected.subtotal);
    const expDisc = Number(expected.discount);
    const expShip = Number(expected.shippingFee);
    const expTotal = Number(expected.grandTotal);
    const expectedSorted = [...expected.items].sort((a, b) =>
      String(a.variantId).localeCompare(String(b.variantId))
    );

    const itemsMatch =
      expectedSorted.length === snapshotItems.length &&
      expectedSorted.every(
        (expItem, idx) =>
          expItem.variantId === snapshotItems[idx].variantId &&
          Number(expItem.quantity) === snapshotItems[idx].quantity &&
          Number(expItem.unitPrice) === snapshotItems[idx].unitPrice &&
          Number(expItem.lineTotal) === snapshotItems[idx].lineTotal
      );

    if (
      !itemsMatch ||
      expSub !== totals.subtotal ||
      expDisc !== totals.discount ||
      expShip !== totals.shippingFee ||
      expTotal !== totals.grandTotal
    ) {
      throw new Problem(
        409,
        "PRICE_OR_CART_CHANGED",
        "Giá bán, giỏ hàng hoặc mã giảm giá đã thay đổi. Vui lòng xem lại bản tóm tắt mới."
      );
    }

    const now = FieldValue.serverTimestamp();
    const orderStatus = "PENDING";
    const paymentStatus = paymentMethod === "COD" ? "COD_DUE" : "SIM_PENDING";
    const paymentRef = paymentMethod === "BANK_SIM" ? `DEMO-${candidateOrderId}` : null;

    for (const upd of stockUpdates) {
      tx.update(upd.ref, { stock: upd.nextStock, updatedAt: now });
    }

    if (couponRef && couponEntity && totals.couponResult?.valid) {
      tx.update(couponRef, {
        usedCount: Number(couponEntity.usedCount || 0) + 1,
        updatedAt: now,
      });
    }

    tx.create(orderRef, {
      uid,
      orderCode: candidateOrderId,
      shipTo,
      items: snapshotItems,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      grandTotal: totals.grandTotal,
      couponSnapshot: totals.couponResult?.valid ? totals.couponResult.snapshot : null,
      paymentMethod,
      paymentStatus,
      paymentRef,
      orderStatus,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(orderRef.collection("events").doc(), {
      actorUid: uid,
      actorRole: "CUSTOMER",
      action: "CREATE_ORDER",
      fromOrderStatus: null,
      toOrderStatus: orderStatus,
      fromPaymentStatus: null,
      toPaymentStatus: paymentStatus,
      reason: null,
      createdAt: now,
    });

    for (const line of cartDocs) {
      tx.delete(userRef.collection("cart").doc(line.id));
    }

    tx.update(userRef, {
      cartRevision: currentRev + 1,
      updatedAt: now,
    });

    tx.set(keyRef, {
      requestHash,
      orderId: candidateOrderId,
      createdAt: now,
    });

    outcome = {
      idempotentReplay: false,
      body: {
        orderId: candidateOrderId,
        orderStatus,
        paymentMethod,
        paymentStatus,
        paymentRef,
        grandTotal: totals.grandTotal,
      },
    };
  });

  return outcome;
}

export async function getCheckoutKeyStatus(uid, rawKey) {
  const key = String(rawKey || "").trim();
  if (!UUID_RE.test(key)) {
    throw new Problem(400, "INVALID_FIELD", "Khóa yêu cầu không hợp lệ.", "key");
  }
  const snap = await catalogDb().doc(`users/${uid}/checkoutKeys/${key}`).get();
  if (!snap.exists) {
    throw new Problem(404, "NOT_FOUND", "Chưa tìm thấy kết quả cho khóa yêu cầu này.");
  }
  return {
    key,
    orderId: snap.data().orderId,
    createdAt: isoOrNull(snap.data().createdAt),
  };
}

export async function listCustomerOrders(uid) {
  const snap = await catalogDb()
    .collection("orders")
    .where("uid", "==", uid)
    .orderBy("createdAt", "desc")
    .get();
  return {
    items: snap.docs.map(formatOrderSummary),
  };
}

export async function getCustomerOrderDetail(uid, orderId) {
  if (!orderId || typeof orderId !== "string" || orderId.includes("/")) {
    throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
  }
  const db = catalogDb();
  const orderRef = db.doc(`orders/${orderId}`);
  const [orderSnap, eventsSnap] = await Promise.all([
    orderRef.get(),
    orderRef.collection("events").orderBy("createdAt", "asc").get(),
  ]);

  if (!orderSnap.exists || orderSnap.data().uid !== uid) {
    throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
  }

  const d = orderSnap.data();
  const ship = d.shipTo || {};

  return {
    id: orderSnap.id,
    orderCode: d.orderCode || orderSnap.id,
    orderStatus: d.orderStatus,
    paymentMethod: d.paymentMethod,
    paymentStatus: d.paymentStatus,
    paymentRef: d.paymentRef || null,
    canCancel: d.orderStatus === "PENDING",
    shipTo: {
      name: ship.recipientName ?? ship.name ?? "",
      recipientName: ship.recipientName ?? ship.name ?? "",
      phone: ship.phone ?? "",
      address: ship.address ?? "",
    },
    items: Array.isArray(d.items) ? d.items : [],
    subtotal: Number(d.subtotal || 0),
    discount: Number(d.discount || 0),
    shippingFee: Number(d.shippingFee ?? 25000),
    grandTotal: Number(d.grandTotal || 0),
    couponSnapshot: d.couponSnapshot || null,
    events: eventsSnap.docs.map(sanitizeEventForCustomer),
    createdAt: isoOrNull(d.createdAt),
    updatedAt: isoOrNull(d.updatedAt),
  };
}

export async function cancelCustomerOrder(uid, orderId, body = {}) {
  if (!orderId || typeof orderId !== "string" || orderId.includes("/")) {
    throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
  }

  const fields = plainFields(body, ["actionId", "expectedStatus", "reason"]);
  const actionId = typeof fields.actionId === "string" ? fields.actionId.trim() : "";
  if (!UUID_RE.test(actionId)) {
    throw new Problem(400, "INVALID_FIELD", "Mã thao tác hủy không hợp lệ.", "actionId");
  }
  const statuses = ["PENDING", "CONFIRMED", "SHIPPING", "COMPLETED", "CANCELLED"];
  if (!statuses.includes(fields.expectedStatus)) {
    throw new Problem(400, "INVALID_FIELD", "Trạng thái đơn hàng không hợp lệ.", "expectedStatus");
  }
  const reason = fields.reason != null ? String(fields.reason).trim() : "";
  if (reason.length > 200) {
    throw new Problem(400, "INVALID_FIELD", "Lý do hủy tối đa 200 ký tự.", "reason");
  }

  const db = catalogDb();
  const userRef = db.doc(`users/${uid}`);
  const orderRef = db.doc(`orders/${orderId}`);
  const eventRef = orderRef.collection("events").doc(actionId);

  await db.runTransaction(async (tx) => {
    const [userSnap, orderSnap, eventSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(orderRef),
      tx.get(eventRef),
    ]);

    if (!userSnap.exists) {
      throw new Problem(404, "NOT_FOUND", "Không tìm thấy hồ sơ khách hàng.");
    }
    if (userSnap.data().status === "LOCKED") {
      throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa.");
    }
    if (!orderSnap.exists || orderSnap.data().uid !== uid) {
      throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
    }

    const order = orderSnap.data();
    if (eventSnap.exists) {
      const previous = eventSnap.data();
      if (previous.actorUid !== uid || previous.action !== "CANCEL_ORDER" ||
          previous.fromOrderStatus !== fields.expectedStatus || (previous.reason || "") !== reason) {
        throw new Problem(409, "IDEMPOTENCY_KEY_REUSED", "Mã thao tác đã được dùng cho một yêu cầu khác.");
      }
      return;
    }

    if (order.orderStatus !== fields.expectedStatus || fields.expectedStatus !== "PENDING") {
      throw new Problem(
        409,
        "STATE_CONFLICT",
        "Chỉ có thể hủy đơn khi đơn hàng đang ở trạng thái Chờ xác nhận."
      );
    }

    const items = Array.isArray(order.items) ? order.items : [];
    if (!items.length) {
      throw new Problem(409, "ORDER_SNAPSHOT_INVALID", "Không thể hoàn kho do đơn hàng không có dữ liệu sản phẩm.");
    }

    const quantities = new Map();
    for (const item of items) {
      if (typeof item.variantId !== "string" || !item.variantId.trim() || item.variantId.includes("/") ||
          !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
        throw new Problem(409, "ORDER_SNAPSHOT_INVALID", "Không thể hoàn kho do dữ liệu sản phẩm trong đơn không hợp lệ.");
      }
      quantities.set(item.variantId, (quantities.get(item.variantId) || 0) + item.quantity);
    }

    const variantEntries = [...quantities.entries()];
    const variantSnaps = await Promise.all(
      variantEntries.map(([variantId]) => tx.get(db.doc(`variants/${variantId}`)))
    );

    const couponCode = normalizeCouponCode(order.couponSnapshot?.code || "");
    const couponRef = couponCode ? db.doc(`coupons/${couponCode}`) : null;
    const couponSnap = couponRef ? await tx.get(couponRef) : null;

    const stockUpdates = variantSnaps.map((variantSnap, index) => {
      const [variantId, quantity] = variantEntries[index];
      if (!variantSnap.exists) {
        throw new Problem(409, "INVENTORY_MISSING", `Không tìm thấy SKU ${variantId} để hoàn kho.`);
      }
      const currentStock = Number(variantSnap.data().stock);
      const nextStock = currentStock + quantity;
      if (!Number.isSafeInteger(currentStock) || currentStock < 0 || !Number.isSafeInteger(nextStock)) {
        throw new Problem(409, "INVENTORY_INVALID", "Dữ liệu tồn kho không hợp lệ; chưa thể hủy đơn.");
      }
      return { ref: variantSnap.ref, stock: nextStock };
    });

    let couponUpdate = null;
    if (couponRef && couponSnap && couponSnap.exists) {
      const usedCount = Number(couponSnap.data().usedCount || 0);
      if (!Number.isSafeInteger(usedCount) || usedCount < 1) {
        throw new Problem(409, "COUPON_INVALID", "Lượt sử dụng mã giảm giá không hợp lệ; chưa thể hủy đơn.");
      }
      couponUpdate = { ref: couponRef, usedCount: usedCount - 1 };
    } else if (couponRef) {
      throw new Problem(409, "COUPON_MISSING", "Không tìm thấy mã giảm giá để hoàn lượt sử dụng.");
    }

    const now = FieldValue.serverTimestamp();
    for (const update of stockUpdates) {
      tx.update(update.ref, { stock: update.stock, updatedAt: now });
    }
    if (couponUpdate) {
      tx.update(couponUpdate.ref, { usedCount: couponUpdate.usedCount, updatedAt: now });
    }

    tx.update(orderRef, {
      orderStatus: "CANCELLED",
      paymentStatus: "VOID",
      cancelReason: reason || "Khách hàng hủy đơn",
      updatedAt: now,
    });

    tx.create(eventRef, {
      actorUid: uid,
      actorRole: "CUSTOMER",
      action: "CANCEL_ORDER",
      fromOrderStatus: fields.expectedStatus,
      toOrderStatus: "CANCELLED",
      fromPaymentStatus: order.paymentStatus,
      toPaymentStatus: "VOID",
      reason: reason || null,
      createdAt: now,
    });
  });

  return getCustomerOrderDetail(uid, orderId);
}
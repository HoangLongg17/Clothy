import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { Problem, plainFields } from "@/lib/account-fields.mjs";
import { normalizeCouponCode } from "@/lib/pricing.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_STATUSES = ["PENDING", "CONFIRMED", "SHIPPING", "COMPLETED", "CANCELLED"];
const SUMMARY_STATUSES = ["PENDING", "CONFIRMED", "SHIPPING"];
const PAGE_SIZE = 50;

function isoOrNull(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function validDocumentId(value, label = "đơn hàng") {
  if (typeof value !== "string" || !value.trim() || value.includes("/") || value.length > 150) {
    throw new Problem(404, "NOT_FOUND", `Không tìm thấy ${label}.`);
  }
  return value;
}

function orderSummary(doc) {
  const data = doc.data();
  return {
    id: doc.id,
    orderCode: data.orderCode || doc.id,
    uid: data.uid || "",
    recipientName: data.shipTo?.recipientName || data.shipTo?.name || "",
    orderStatus: data.orderStatus || "PENDING",
    paymentMethod: data.paymentMethod || "",
    paymentStatus: data.paymentStatus || "",
    grandTotal: Number(data.grandTotal || 0),
    createdAt: isoOrNull(data.createdAt),
  };
}

async function countOrderStatuses(db) {
  const counts = await Promise.all(SUMMARY_STATUSES.map(async (status) => {
    const snapshot = await db.collection("orders").where("orderStatus", "==", status).count().get();
    return [status, snapshot.data().count];
  }));
  return Object.fromEntries(counts);
}

export async function listAdminOrders(ctx, request) {
  const params = new URL(request.url).searchParams;
  const status = params.get("status") || "";
  const orderCode = (params.get("orderCode") || "").trim();
  const cursor = params.get("cursor") || "";
  if (status && !ORDER_STATUSES.includes(status)) {
    throw new Problem(400, "INVALID_FIELD", "Trạng thái đơn hàng không hợp lệ.", "status");
  }
  if (orderCode.length > 150 || orderCode.includes("/")) {
    throw new Problem(400, "INVALID_FIELD", "Mã đơn hàng không hợp lệ.", "orderCode");
  }
  if (cursor && (cursor.length > 150 || cursor.includes("/"))) {
    throw new Problem(400, "INVALID_FIELD", "Vị trí trang không hợp lệ.", "cursor");
  }

  if (orderCode) {
    const [snapshot, summary] = await Promise.all([
      ctx.db.doc(`orders/${orderCode}`).get(),
      countOrderStatuses(ctx.db),
    ]);
    if (snapshot.exists && (snapshot.data().orderCode || snapshot.id) === orderCode) {
      const matchesStatus = !status || snapshot.data().orderStatus === status;
      return { items: matchesStatus ? [orderSummary(snapshot)] : [], nextCursor: null, summary };
    }
    const matches = await ctx.db.collection("orders").where("orderCode", "==", orderCode).limit(PAGE_SIZE + 1).get();
    const docs = matches.docs.filter((doc) => !status || doc.data().orderStatus === status);
    return {
      items: docs.slice(0, PAGE_SIZE).map(orderSummary),
      nextCursor: docs.length > PAGE_SIZE ? docs[PAGE_SIZE - 1].id : null,
      summary,
    };
  }

  let query = ctx.db.collection("orders");
  if (status) query = query.where("orderStatus", "==", status);
  query = query.orderBy("createdAt", "desc");
  if (cursor) {
    const cursorSnapshot = await ctx.db.doc(`orders/${cursor}`).get();
    if (!cursorSnapshot.exists) {
      throw new Problem(400, "INVALID_FIELD", "Không tìm thấy vị trí trang.", "cursor");
    }
    query = query.startAfter(cursorSnapshot);
  }
  const [snapshot, summary] = await Promise.all([
    query.limit(PAGE_SIZE + 1).get(),
    countOrderStatuses(ctx.db),
  ]);
  const docs = snapshot.docs.slice(0, PAGE_SIZE);
  return {
    items: docs.map(orderSummary),
    nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : null,
    summary,
  };
}

function adminEvent(doc) {
  const data = doc.data();
  return {
    id: doc.id,
    actorUid: data.actorUid || "",
    actorRole: data.actorRole || "",
    action: data.action || "",
    fromOrderStatus: data.fromOrderStatus ?? null,
    toOrderStatus: data.toOrderStatus ?? null,
    fromPaymentStatus: data.fromPaymentStatus ?? null,
    toPaymentStatus: data.toPaymentStatus ?? null,
    reason: data.reason || null,
    createdAt: isoOrNull(data.createdAt),
  };
}

export async function getAdminOrderDetail(ctx, rawOrderId) {
  const orderId = validDocumentId(rawOrderId);
  const orderRef = ctx.db.doc(`orders/${orderId}`);
  const [orderSnapshot, eventSnapshot] = await Promise.all([
    orderRef.get(),
    orderRef.collection("events").orderBy("createdAt", "asc").get(),
  ]);
  if (!orderSnapshot.exists) throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");

  const data = orderSnapshot.data();
  const shipTo = data.shipTo || {};
  return {
    ...orderSummary(orderSnapshot),
    shipTo: {
      recipientName: shipTo.recipientName || shipTo.name || "",
      phone: shipTo.phone || "",
      address: shipTo.address || "",
    },
    items: Array.isArray(data.items) ? data.items : [],
    subtotal: Number(data.subtotal || 0),
    discount: Number(data.discount || 0),
    shippingFee: Number(data.shippingFee || 0),
    couponSnapshot: data.couponSnapshot || null,
    paymentRef: data.paymentRef || null,
    cancelReason: data.cancelReason || null,
    updatedAt: isoOrNull(data.updatedAt),
    events: eventSnapshot.docs.map(adminEvent),
  };
}

function nextState(order, action) {
  if (action === "CONFIRM_COD" && order.orderStatus === "PENDING" &&
      order.paymentMethod === "COD" && order.paymentStatus === "COD_DUE") {
    return { orderStatus: "CONFIRMED", paymentStatus: "COD_DUE" };
  }
  if (action === "CONFIRM_BANK_SIM" && order.orderStatus === "PENDING" &&
      order.paymentMethod === "BANK_SIM" && order.paymentStatus === "SIM_PENDING") {
    return { orderStatus: "CONFIRMED", paymentStatus: "SIM_PAID" };
  }
  if (action === "START_SHIPPING" && order.orderStatus === "CONFIRMED" &&
      (order.paymentStatus === "COD_DUE" || order.paymentStatus === "SIM_PAID")) {
    return { orderStatus: "SHIPPING", paymentStatus: order.paymentStatus };
  }
  if (action === "COMPLETE" && order.orderStatus === "SHIPPING") {
    if (order.paymentMethod === "COD" && order.paymentStatus === "COD_DUE") {
      return { orderStatus: "COMPLETED", paymentStatus: "COD_COLLECTED" };
    }
    if (order.paymentMethod === "BANK_SIM" && order.paymentStatus === "SIM_PAID") {
      return { orderStatus: "COMPLETED", paymentStatus: "SIM_PAID" };
    }
  }
  if (action === "CANCEL" && ["PENDING", "CONFIRMED"].includes(order.orderStatus)) {
    return { orderStatus: "CANCELLED", paymentStatus: "VOID" };
  }
  return null;
}

function adjustmentReason(value, required = false) {
  if (value == null && !required) return "";
  if (typeof value !== "string") {
    throw new Problem(400, "INVALID_FIELD", "Lý do cần từ 5 đến 200 ký tự.", "reason");
  }
  const reason = value.trim();
  if ((required && reason.length < 5) || reason.length > 200) {
    throw new Problem(400, "INVALID_FIELD", "Lý do cần từ 5 đến 200 ký tự.", "reason");
  }
  return reason;
}

async function restoreOrderResources(ctx, order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const quantities = new Map();
  for (const item of items) {
    if (typeof item.variantId !== "string" || !item.variantId.trim() || item.variantId.includes("/") ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new Problem(409, "ORDER_SNAPSHOT_INVALID", "Không thể hoàn kho do dữ liệu sản phẩm trong đơn không hợp lệ.");
    }
    quantities.set(item.variantId, (quantities.get(item.variantId) || 0) + item.quantity);
  }

  const variantRefs = [...quantities.keys()].map((id) => ctx.db.doc(`variants/${id}`));
  const couponCode = normalizeCouponCode(order.couponSnapshot?.code || "");
  const couponRef = couponCode ? ctx.db.doc(`coupons/${couponCode}`) : null;
  const snapshots = await Promise.all([
    ...variantRefs.map((ref) => ctx.tx.get(ref)),
    ...(couponRef ? [ctx.tx.get(couponRef)] : []),
  ]);
  const variantSnapshots = snapshots.slice(0, variantRefs.length);
  const couponSnapshot = couponRef ? snapshots[variantRefs.length] : null;
  const stockUpdates = variantSnapshots.map((snapshot, index) => {
    if (!snapshot.exists) {
      throw new Problem(409, "INVENTORY_MISSING", "Không tìm thấy SKU để hoàn kho. Vui lòng kiểm tra dữ liệu tồn kho.");
    }
    const currentStock = Number(snapshot.data().stock);
    const nextStock = currentStock + quantities.get(snapshot.id);
    if (!Number.isSafeInteger(currentStock) || currentStock < 0 || !Number.isSafeInteger(nextStock)) {
      throw new Problem(409, "INVENTORY_INVALID", "Dữ liệu tồn kho không hợp lệ; chưa thể hủy đơn.");
    }
    return { ref: variantRefs[index], stock: nextStock };
  });

  let couponUpdate = null;
  if (couponCode) {
    if (!couponSnapshot?.exists) {
      throw new Problem(409, "COUPON_MISSING", "Không tìm thấy mã giảm giá để hoàn lượt sử dụng.");
    }
    const usedCount = Number(couponSnapshot.data().usedCount || 0);
    if (!Number.isSafeInteger(usedCount) || usedCount < 1) {
      throw new Problem(409, "COUPON_INVALID", "Lượt sử dụng mã giảm giá không hợp lệ; chưa thể hủy đơn.");
    }
    couponUpdate = { ref: couponRef, usedCount: usedCount - 1 };
  }
  return { stockUpdates, couponUpdate };
}

export async function applyAdminOrderAction(ctx, rawOrderId, rawBody = {}) {
  const orderId = validDocumentId(rawOrderId);
  const body = plainFields(rawBody, ["actionId", "action", "expectedStatus", "reason"]);
  const actionId = typeof body.actionId === "string" ? body.actionId.trim() : "";
  if (!UUID_RE.test(actionId)) {
    throw new Problem(400, "INVALID_FIELD", "Mã thao tác không hợp lệ.", "actionId");
  }
  const actions = ["CONFIRM_COD", "CONFIRM_BANK_SIM", "START_SHIPPING", "COMPLETE", "CANCEL"];
  if (!actions.includes(body.action)) {
    throw new Problem(400, "INVALID_FIELD", "Thao tác đơn hàng không hợp lệ.", "action");
  }
  if (!ORDER_STATUSES.includes(body.expectedStatus)) {
    throw new Problem(400, "INVALID_FIELD", "Trạng thái đơn hàng không hợp lệ.", "expectedStatus");
  }
  const reason = adjustmentReason(body.reason, body.action === "CANCEL");
  const orderRef = ctx.db.doc(`orders/${orderId}`);
  const eventRef = orderRef.collection("events").doc(actionId);
  const [orderSnapshot, eventSnapshot] = await Promise.all([
    ctx.tx.get(orderRef),
    ctx.tx.get(eventRef),
  ]);
  if (!orderSnapshot.exists) throw new Problem(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
  const order = orderSnapshot.data();

  if (eventSnapshot.exists) {
    const previous = eventSnapshot.data();
    if (previous.actorUid !== ctx.identity.uid || previous.action !== body.action ||
        previous.fromOrderStatus !== body.expectedStatus || (previous.reason || "") !== reason) {
      throw new Problem(409, "IDEMPOTENCY_KEY_REUSED", "Mã thao tác đã được dùng cho một yêu cầu khác.");
    }
    return { id: orderId, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus, replayed: true };
  }

  if (order.orderStatus !== body.expectedStatus) {
    throw new Problem(409, "STATE_CONFLICT", "Trạng thái đơn hàng đã thay đổi. Tải lại dữ liệu trước khi tiếp tục.");
  }
  const next = nextState(order, body.action);
  if (!next) {
    throw new Problem(409, "STATE_CONFLICT", "Không thể thực hiện thao tác này ở trạng thái hiện tại.");
  }

  const resources = body.action === "CANCEL" ? await restoreOrderResources(ctx, order) : null;
  const now = FieldValue.serverTimestamp();
  for (const update of resources?.stockUpdates || []) {
    ctx.tx.update(update.ref, { stock: update.stock, updatedAt: now });
  }
  if (resources?.couponUpdate) {
    ctx.tx.update(resources.couponUpdate.ref, { usedCount: resources.couponUpdate.usedCount, updatedAt: now });
  }
  ctx.tx.update(orderRef, {
    ...next,
    ...(body.action === "CANCEL" ? { cancelReason: reason } : {}),
    updatedAt: now,
  });
  ctx.tx.create(eventRef, {
    actorUid: ctx.identity.uid,
    actorRole: "ADMIN",
    action: body.action,
    fromOrderStatus: order.orderStatus,
    toOrderStatus: next.orderStatus,
    fromPaymentStatus: order.paymentStatus,
    toPaymentStatus: next.paymentStatus,
    reason: reason || null,
    createdAt: now,
  });
  return { id: orderId, orderStatus: next.orderStatus, paymentStatus: next.paymentStatus, replayed: false };
}

export async function adjustVariantInventory(ctx, rawVariantId, rawBody = {}) {
  const variantId = validDocumentId(rawVariantId, "SKU");
  const body = plainFields(rawBody, ["adjustmentId", "delta", "reason"]);
  const adjustmentId = typeof body.adjustmentId === "string" ? body.adjustmentId.trim() : "";
  if (!UUID_RE.test(adjustmentId)) {
    throw new Problem(400, "INVALID_FIELD", "Mã điều chỉnh tồn không hợp lệ.", "adjustmentId");
  }
  if (!Number.isSafeInteger(body.delta) || body.delta === 0) {
    throw new Problem(400, "INVALID_FIELD", "Số lượng điều chỉnh phải là số nguyên khác 0.", "delta");
  }
  const reason = adjustmentReason(body.reason, true);
  const eventRef = ctx.db.doc(`adminEvents/${adjustmentId}`);
  const variantRef = ctx.db.doc(`variants/${variantId}`);
  const [eventSnapshot, variantSnapshot] = await Promise.all([
    ctx.tx.get(eventRef),
    ctx.tx.get(variantRef),
  ]);

  if (eventSnapshot.exists) {
    const previous = eventSnapshot.data();
    if (previous.actorUid !== ctx.identity.uid || previous.targetId !== variantId ||
        previous.delta !== body.delta || previous.reason !== reason) {
      throw new Problem(409, "IDEMPOTENCY_KEY_REUSED", "Mã điều chỉnh đã được dùng cho một yêu cầu khác.");
    }
    return {
      adjustmentId,
      variantId,
      beforeStock: previous.beforeStock,
      stock: previous.afterStock,
      replayed: true,
    };
  }
  if (!variantSnapshot.exists) throw new Problem(404, "NOT_FOUND", "Không tìm thấy SKU.");
  const beforeStock = Number(variantSnapshot.data().stock);
  const afterStock = beforeStock + body.delta;
  if (!Number.isSafeInteger(beforeStock) || beforeStock < 0 || !Number.isSafeInteger(afterStock) || afterStock < 0) {
    throw new Problem(422, "STOCK_OUT_OF_RANGE", "Tồn kho sau điều chỉnh phải là số nguyên không âm.");
  }

  const now = FieldValue.serverTimestamp();
  ctx.tx.update(variantRef, { stock: afterStock, updatedAt: now });
  ctx.tx.create(eventRef, {
    actorUid: ctx.identity.uid,
    actorRole: "ADMIN",
    action: "ADJUST_INVENTORY",
    targetType: "VARIANT",
    targetId: variantId,
    adjustmentId,
    delta: body.delta,
    beforeStock,
    afterStock,
    reason,
    createdAt: now,
  });
  return { adjustmentId, variantId, beforeStock, stock: afterStock, replayed: false };
}

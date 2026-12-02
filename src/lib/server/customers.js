import "server-only";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { plainFields, invalid, Problem, textField } from "../account-fields.mjs";
import { docId, oneOf } from "../merchandise-fields.mjs";
import { profileView } from "./accounts.js";
import { notFound, revision } from "./merchandise.js";

const PAGE = 25;
const iso = (stamp) => stamp?.toDate?.().toISOString() || null;
function customer(doc) {
  if (!doc.exists || doc.get("accountType") !== "CUSTOMER") throw notFound();
  return { ...profileView(doc.id, doc.data()), revision: doc.get("revision") ?? 0,
    statusReason: doc.get("statusReason") ?? "", statusChangedAt: iso(doc.get("statusChangedAt")) };
}
export async function listCustomers({ db, tx }, params) {
  const prefix = (params.get("email") ?? "").trim().toLowerCase();
  if (prefix.length > 254) invalid("email", "Tiền tố email quá dài.");
  let query = db.collection("users").where("accountType", "==", "CUSTOMER").orderBy("emailKey").orderBy(FieldPath.documentId());
  query = query.startAt(prefix).endAt(prefix + "\uf8ff");
  const after = params.get("cursor");
  if (after) {
    const snap = await tx.get(db.collection("users").doc(docId(after)));
    if (!snap.exists || snap.get("accountType") !== "CUSTOMER" || !snap.get("emailKey")?.startsWith(prefix)) invalid("cursor", "Mốc trang không hợp lệ.");
    query = query.startAfter(snap.get("emailKey"), snap.id);
  }
  const snap = await tx.get(query.limit(PAGE + 1));
  const items = snap.docs.slice(0, PAGE).map((doc) => ({ uid: doc.id, email: doc.get("email"), displayName: doc.get("displayName"), status: doc.get("status") }));
  return { items, nextCursor: snap.size > PAGE ? items.at(-1).uid : null };
}
function orderSummary(snap) {
  const d = snap.data();
  return { id: snap.id, orderStatus: d.orderStatus, paymentStatus: d.paymentStatus,
    grandTotal: d.grandTotal, createdAt: iso(d.createdAt) };
}
export async function ordersFor({ tx, db }, uid, cursor) {
  let q = db.collection("orders").where("uid", "==", uid).orderBy("createdAt", "desc");
  if (cursor) {
    const last = await tx.get(db.collection("orders").doc(docId(cursor)));
    if (!last.exists || last.get("uid") !== uid) throw notFound();
    q = q.startAfter(last);
  }
  const snap = await tx.get(q.limit(PAGE + 1));
  const items = snap.docs.slice(0, PAGE).map(orderSummary);
  return { items, nextCursor: snap.size > PAGE ? items.at(-1).id : null };
}
export async function ownOrder({ tx, db, identity }, id) {
  const snap = await tx.get(db.collection("orders").doc(docId(id)));
  if (!snap.exists || snap.get("uid") !== identity.uid) throw notFound();
  const { shipTo = {}, items = [] } = snap.data();
  return { ...orderSummary(snap), shipTo: { name: shipTo.recipientName ?? shipTo.name ?? shipTo.displayName ?? shipTo.fullName ?? "", phone: shipTo.phone, address: shipTo.address },
    items: items.map((i) => ({ name: i.name ?? i.productName, size: i.size, colorName: i.colorName, quantity: i.quantity, unitPrice: i.unitPrice ?? i.unitPriceVnd })) };
}
export async function customerDetail(ctx, uid, cursor) {
  const snap = await ctx.tx.get(ctx.db.collection("users").doc(docId(uid)));
  const profile = customer(snap);
  return { profile, orders: await ordersFor(ctx, uid, cursor) };
}
export async function setStatus({ tx, db, identity }, uid, input) {
  plainFields(input, ["status", "reason", "expectedRevision"]);
  const status = oneOf(input.status, ["LOCKED", "ACTIVE"], "status", "Trạng thái");
  const reason = textField(input.reason, "reason", 5, 200, "Lý do");
  const ref = db.collection("users").doc(docId(uid));
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound();
  if (snap.get("accountType") !== "CUSTOMER" || identity.uid === uid)
    throw new Problem(403, "FORBIDDEN", "Chỉ có thể khóa hoặc mở tài khoản khách hàng.");
  revision(snap, input.expectedRevision);
  const before = snap.get("status");
  if (before === status) throw new Problem(409, "STATE_CONFLICT", "Tài khoản đã ở trạng thái này. Hãy tải lại.");
  const at = FieldValue.serverTimestamp();
  tx.update(ref, { status, statusReason: reason, statusChangedAt: at, updatedAt: at, revision: FieldValue.increment(1) });
  tx.create(db.collection("adminEvents").doc(), { action: status === "LOCKED" ? "LOCK_CUSTOMER" : "UNLOCK_CUSTOMER",
    actorUid: identity.uid, targetId: uid, before, after: status, reason, createdAt: at });
  return { uid, status };
}

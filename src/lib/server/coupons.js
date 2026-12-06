// src/lib/server/coupons.js
import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { catalogDb } from "./firebase-admin.js";
import { Problem } from "@/lib/account-fields.mjs";
import { normalizeCouponCode, validateCouponFormat } from "@/lib/pricing.mjs";

function formatCouponDoc(doc) {
  const data = doc.data();
  return {
    id: doc.id,
    code: doc.id,
    type: data.type,
    value: Number(data.value),
    minSubtotal: Number(data.minSubtotal || 0),
    maxDiscount: data.maxDiscount ?? null,
    startsAt: data.startsAt?.toDate ? data.startsAt.toDate().toISOString() : null,
    endsAt: data.endsAt?.toDate ? data.endsAt.toDate().toISOString() : null,
    maxUses: data.maxUses ?? null,
    usedCount: Number(data.usedCount || 0),
    active: Boolean(data.active),
    revision: Number(data.revision || 0),
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null,
  };
}

export async function getCouponByCode(rawCode) {
  const code = normalizeCouponCode(rawCode);
  if (!code) return null;
  const snap = await catalogDb().doc(`coupons/${code}`).get();
  if (!snap.exists) return null;
  return formatCouponDoc(snap);
}

export async function listCouponsAdmin() {
  const snap = await catalogDb().collection("coupons").orderBy("__name__").get();
  return snap.docs.map(formatCouponDoc);
}

function parseCouponPayload(body, isCreate = true) {
  const out = {};

  if (isCreate) {
    const formatErr = validateCouponFormat(body.code);
    if (formatErr || !body.code) {
      throw new Problem(400, "INVALID_FIELD", formatErr?.message || "Mã giảm giá là bắt buộc.", "code");
    }
    out.code = normalizeCouponCode(body.code);
  }

  if (isCreate || "type" in body) {
    if (!["FIXED", "PERCENT"].includes(body.type)) {
      throw new Problem(400, "INVALID_FIELD", "Loại giảm giá phải là FIXED hoặc PERCENT.", "type");
    }
    out.type = body.type;
  }

  if (isCreate || "value" in body) {
    const val = Number(body.value);
    if (!Number.isInteger(val) || val <= 0) {
      throw new Problem(400, "INVALID_FIELD", "Mức giảm phải là số nguyên dương.", "value");
    }
    out.value = val;
  }

  if (isCreate || "minSubtotal" in body) {
    const minSub = body.minSubtotal === "" || body.minSubtotal == null ? 0 : Number(body.minSubtotal);
    if (!Number.isInteger(minSub) || minSub < 0) {
      throw new Problem(400, "INVALID_FIELD", "Giá trị đơn tối thiểu phải là số nguyên không âm.", "minSubtotal");
    }
    out.minSubtotal = minSub;
  }

  if (isCreate || "maxDiscount" in body) {
    if (body.maxDiscount === "" || body.maxDiscount == null) {
      out.maxDiscount = null;
    } else {
      const maxD = Number(body.maxDiscount);
      if (!Number.isInteger(maxD) || maxD <= 0) {
        throw new Problem(400, "INVALID_FIELD", "Giảm tối đa phải là số nguyên dương.", "maxDiscount");
      }
      out.maxDiscount = maxD;
    }
  }

  if (isCreate || "maxUses" in body) {
    if (body.maxUses === "" || body.maxUses == null) {
      out.maxUses = null;
    } else {
      const maxU = Number(body.maxUses);
      if (!Number.isInteger(maxU) || maxU <= 0) {
        throw new Problem(400, "INVALID_FIELD", "Giới hạn lượt sử dụng phải là số nguyên dương.", "maxUses");
      }
      out.maxUses = maxU;
    }
  }

  if (isCreate || "startsAt" in body) {
    if (!body.startsAt) {
      out.startsAt = null;
    } else {
      const d = new Date(body.startsAt);
      if (Number.isNaN(d.getTime())) {
        throw new Problem(400, "INVALID_FIELD", "Thời điểm bắt đầu không hợp lệ.", "startsAt");
      }
      out.startsAt = Timestamp.fromDate(d);
    }
  }

  if (isCreate || "endsAt" in body) {
    if (!body.endsAt) {
      out.endsAt = null;
    } else {
      const d = new Date(body.endsAt);
      if (Number.isNaN(d.getTime())) {
        throw new Problem(400, "INVALID_FIELD", "Thời điểm kết thúc không hợp lệ.", "endsAt");
      }
      out.endsAt = Timestamp.fromDate(d);
    }
  }

  if (isCreate || "active" in body) {
    out.active = Boolean(body.active ?? true);
  }

  return out;
}

export async function createCouponAdmin(body) {
  const payload = parseCouponPayload(body, true);
  if (payload.type === "PERCENT" && payload.value > 100) {
    throw new Problem(422, "INVALID_COUPON_RULE", "Tỷ lệ giảm theo phần trăm phải từ 1 đến 100.", "value");
  }
  if (payload.type === "FIXED") {
    payload.maxDiscount = null;
  }
  if (payload.startsAt && payload.endsAt && payload.endsAt.toMillis() <= payload.startsAt.toMillis()) {
    throw new Problem(422, "INVALID_COUPON_RULE", "Thời điểm kết thúc phải sau thời điểm bắt đầu.", "endsAt");
  }

  const db = catalogDb();
  const ref = db.doc(`coupons/${payload.code}`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      throw new Problem(409, "ALREADY_EXISTS", `Mã giảm giá ${payload.code} đã tồn tại.`, "code");
    }
    const { code, ...fields } = payload;
    tx.create(ref, {
      ...fields,
      usedCount: 0,
      revision: 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return getCouponByCode(payload.code);
}

export async function updateCouponAdmin(rawCode, body) {
  const code = normalizeCouponCode(rawCode);
  const expectedRevision = Number(body.expectedRevision);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new Problem(400, "INVALID_FIELD", "Thiếu phiên bản tài nguyên hợp lệ.", "expectedRevision");
  }

  const patch = parseCouponPayload(body, false);
  const db = catalogDb();
  const ref = db.doc(`coupons/${code}`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Problem(404, "NOT_FOUND", "Không tìm thấy mã giảm giá.");
    }
    const current = snap.data();
    const currentRev = Number(current.revision || 0);
    if (currentRev !== expectedRevision) {
      throw new Problem(409, "STATE_CONFLICT", "Mã giảm giá vừa được cập nhật ở nơi khác. Vui lòng tải lại.");
    }

    const nextType = patch.type ?? current.type;
    const nextValue = patch.value ?? current.value;
    const nextStarts = "startsAt" in patch ? patch.startsAt : current.startsAt;
    const nextEnds = "endsAt" in patch ? patch.endsAt : current.endsAt;
    const nextMaxUses = "maxUses" in patch ? patch.maxUses : current.maxUses;
    const usedCount = Number(current.usedCount || 0);

    if (nextType === "PERCENT" && nextValue > 100) {
      throw new Problem(422, "INVALID_COUPON_RULE", "Tỷ lệ giảm theo phần trăm phải từ 1 đến 100.", "value");
    }
    if (nextType === "FIXED") {
      patch.maxDiscount = null;
    }
    if (nextStarts && nextEnds && nextEnds.toMillis() <= nextStarts.toMillis()) {
      throw new Problem(422, "INVALID_COUPON_RULE", "Thời điểm kết thúc phải sau thời điểm bắt đầu.", "endsAt");
    }
    if (nextMaxUses !== null && nextMaxUses < usedCount) {
      throw new Problem(
        422,
        "INVALID_COUPON_RULE",
        `Giới hạn lượt mới (${nextMaxUses}) không được nhỏ hơn số lượt đã dùng (${usedCount}).`,
        "maxUses"
      );
    }

    tx.update(ref, {
      ...patch,
      revision: currentRev + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return getCouponByCode(code);
}
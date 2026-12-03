import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emulator || "")) {
  throw new Error("Chỉ cho phép nạp dữ liệu mẫu vào Firestore Emulator cục bộ.");
}
const projectId = process.env.FIREBASE_PROJECT_ID || "demo-clothy";
const db = getFirestore(initializeApp({ projectId }));

const now = Timestamp.fromDate(new Date());
const documents = new Map();

function save(collection, id, data) {
  documents.set(collection + "/" + id, { ...data, updatedAt: now });
}

// LOP10: giảm 10%, đơn tối thiểu 300.000đ, giảm tối đa 50.000đ, tối đa 3 lượt sử dụng.
save("coupons", "LOP10", {
  code: "LOP10",
  type: "PERCENT",
  value: 10,
  minSubtotal: 300000,
  maxDiscount: 50000,
  startsAt: null,
  endsAt: null,
  maxUses: 3,
  usedCount: 0,
  active: true,
  createdAt: now,
});

// BAN30: giảm cố định 30.000đ, đơn tối thiểu 100.000đ, không giới hạn lượt dùng.
save("coupons", "BAN30", {
  code: "BAN30",
  type: "FIXED",
  value: 30000,
  minSubtotal: 100000,
  maxDiscount: null,
  startsAt: null,
  endsAt: null,
  maxUses: null,
  usedCount: 0,
  active: true,
  createdAt: now,
});

try {
  const batch = db.batch();
  for (const [path, data] of documents) {
    batch.set(db.doc(path), data);
  }
  await batch.commit();
  console.log(`Đã nạp ${documents.size} mã giảm giá mẫu vào ${projectId} (Emulator).`);
  for (const id of documents.keys()) {
    if (id.startsWith("coupons/")) console.log(" -", id);
  }
} finally {
  await db.terminate();
}
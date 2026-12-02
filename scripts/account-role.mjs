import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { catalogApp, catalogDb } from "../src/lib/server/firebase-admin.js";
import { bootstrap } from "../src/lib/server/accounts.js";

const [action, uid] = process.argv.slice(2);
if (!["grant", "revoke"].includes(action) || !uid || uid.includes("/"))
  throw new Error("Cách dùng: npm run account:role -- grant|revoke UID");
if (!!process.env.FIRESTORE_EMULATOR_HOST !== !!process.env.FIREBASE_AUTH_EMULATOR_HOST)
  throw new Error("Cần trỏ cả Auth và Firestore về cùng môi trường.");
const auth = getAuth(catalogApp());
const db = catalogDb();
try {
  const user = await auth.getUser(uid);
  const claims = { ...user.customClaims };
  const ref = db.collection("users").doc(uid);
  if (action === "grant") {
    await bootstrap({ uid, email: user.email, name: user.displayName });
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      if (doc.get("status") !== "ACTIVE") throw new Error("Tài khoản cần ở trạng thái hoạt động.");
      tx.update(ref, { accountType: "ADMIN", updatedAt: FieldValue.serverTimestamp() });
    });
    await auth.setCustomUserClaims(uid, { ...claims, admin: true });
  } else {
    await ref.update({ accountType: "CUSTOMER", updatedAt: FieldValue.serverTimestamp() });
    delete claims.admin;
    await auth.setCustomUserClaims(uid, claims);
    await auth.revokeRefreshTokens(uid);
  }
  console.log("Đã cập nhật quyền trong " + process.env.FIREBASE_PROJECT_ID + ". Đăng xuất rồi đăng nhập lại.");
} finally { await db.terminate(); }

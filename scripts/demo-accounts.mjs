import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { execFileSync } from "node:child_process";

const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
const local = /^(localhost|127\.0\.0\.1):\d+$/;
if (projectId !== "demo-clothy" || !local.test(process.env.FIRESTORE_EMULATOR_HOST || "") || !local.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || ""))
  throw new Error("Dữ liệu trải nghiệm chỉ được tạo trên Auth và Firestore Emulator của demo-clothy.");
const app = initializeApp({ projectId }), db = getFirestore(app), auth = getAuth(app);
try {
  const empty = (await db.collection("products").limit(1).get()).empty;
  if (empty) execFileSync(process.execPath, ["scripts/seed-catalog.mjs"], { env:{ ...process.env, FIREBASE_PROJECT_ID: projectId }, stdio:"inherit" });
  for (const [uid, email, displayName, accountType] of [
    ["clothy-demo-customer","khach@clothy.test","Minh Anh","CUSTOMER"],
    ["clothy-demo-admin","admin@clothy.test","Quản trị CLOTHY","ADMIN"],
  ]) {
    try { await auth.getUser(uid); } catch (err) {
      if (err.code !== "auth/user-not-found") throw err;
      await auth.createUser({ uid, email, displayName, password:"ClothyDemo123" });
    }
    await db.runTransaction(async (tx) => {
      const ref = db.collection("users").doc(uid);
      if ((await tx.get(ref)).exists) return;
      tx.create(ref, { email, displayName, emailKey:email, accountType, status:"ACTIVE", cartRevision:0, revision:0,
        address:"", phone:"", createdAt:FieldValue.serverTimestamp(), updatedAt:FieldValue.serverTimestamp() });
    });
    if (accountType === "ADMIN") await auth.setCustomUserClaims(uid, { admin:true });
  }
  const receipt = db.collection("orders").doc("CL-DEMO-01");
  await db.runTransaction(async (tx) => {
    if ((await tx.get(receipt)).exists) return;
    const at = FieldValue.serverTimestamp();
    tx.create(receipt, { uid:"clothy-demo-customer", createdAt:at, updatedAt:at, orderStatus:"COMPLETED", paymentStatus:"COD_COLLECTED",
      paymentMethod:"COD", shipTo:{ recipientName:"Minh Anh",phone:"0900000000",address:"Địa chỉ giao hàng mẫu, TP. Hồ Chí Minh" },
      items:[{ productId:"ao-thun-co-tron",variantId:"ao-thun-co-tron~M~den",productName:"Áo thun cổ tròn",size:"M",colorName:"Đen",unitPrice:200000,quantity:1,lineTotal:200000 }],
      subtotal:200000,discount:0,shippingFee:25000,grandTotal:225000,couponSnapshot:null });
  });
  console.log("CLOTHY demo | Khách: khach@clothy.test | Quản trị: admin@clothy.test | Mật khẩu: ClothyDemo123");
} finally { await db.terminate(); await deleteApp(app); }

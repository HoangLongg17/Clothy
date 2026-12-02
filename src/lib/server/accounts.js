import "server-only";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { catalogApp, catalogDb } from "./firebase-admin.js";
import { fullName, Problem, profileChanges } from "../account-fields.mjs";

const now = () => FieldValue.serverTimestamp();
const authenticationRequired = () => new Problem(401, "AUTH_REQUIRED", "Vui lòng đăng nhập để tiếp tục.");

export async function verifyIdentity(token) {
  if (!token || typeof token !== "string") throw authenticationRequired();
  try {
    return await getAuth(catalogApp()).verifyIdToken(token, true);
  } catch (error) {
    if (["auth/argument-error", "auth/invalid-argument", "auth/invalid-id-token", "auth/id-token-expired", "auth/id-token-revoked",
      "auth/user-disabled", "auth/user-not-found"].includes(error.code)) throw authenticationRequired();
    throw error;
  }
}

function authorize(identity, data, admin) {
  if (data.status !== "ACTIVE") throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa. Vui lòng liên hệ cửa hàng.");
  if (admin && !(identity.admin === true && data.accountType === "ADMIN"))
    throw new Problem(403, "FORBIDDEN", "Tài khoản này không có quyền quản trị.");
}

export function profileView(uid, data) {
  return { uid, displayName: data.displayName || "", email: data.email || "", phone: data.phone || "",
    address: data.address || "", status: data.status };
}

export async function bootstrap(identity, providedName) {
  const db = catalogDb();
  const ref = db.collection("users").doc(identity.uid);
  return db.runTransaction(async (tx) => {
    const profile = await tx.get(ref);
    const old = profile.data();
    if (old) authorize(identity, old, false);
    const email = identity.email;
    if (typeof email !== "string" || !email.trim()) throw new Problem(403, "EMAIL_REQUIRED", "Tài khoản cần có email đăng nhập.");
    const emailKey = email.trim().toLowerCase();
    let displayName = old?.displayName;
    if (!displayName) {
      const supplied = providedName ?? identity.name;
      if (!supplied) throw new Problem(409, "NAME_REQUIRED", "Nhập họ tên để hoàn tất hồ sơ.", "displayName");
      displayName = fullName(supplied);
    }
    if (!old) {
      const data = { displayName, email, emailKey, accountType: "CUSTOMER", status: "ACTIVE", phone: "", address: "",
        cartRevision: 0, revision: 0, createdAt: now(), updatedAt: now() };
      tx.create(ref, data);
      return data;
    }
    // Older shopping profiles may predate accountType and emailKey. Preserve cart, status and any admin role.
    const changes = {};
    if (!old.accountType) changes.accountType = "CUSTOMER";
    if (!old.displayName) changes.displayName = displayName;
    if (old.email !== email || old.emailKey !== emailKey) Object.assign(changes, { email, emailKey });
    if (Object.keys(changes).length) tx.update(ref, { ...changes, updatedAt: now() });
    return { ...old, ...changes };
  });
}

export function ownProfile(identity, data) {
  return { ...profileView(identity.uid, data), isAdmin: data.accountType === "ADMIN" && identity.admin === true };
}

export async function withAccount(identity, admin, operation) {
  const db = catalogDb();
  const ref = db.collection("users").doc(identity.uid);
  async function run() {
    return db.runTransaction(async (tx) => {
      const profile = await tx.get(ref);
      if (!profile.exists) throw new Problem(409, "PROFILE_MISSING", "Cần khởi tạo hồ sơ.");
      const user = profile.data();
      authorize(identity, user, admin);
      return operation({ db, tx, ref, user, identity });
    });
  }
  try { return await run(); } catch (error) {
    if (error.code !== "PROFILE_MISSING") throw error;
    await bootstrap(identity);
    return run();
  }
}

export function updateOwn(ctx, input) {
  const data = profileChanges(input);
  ctx.tx.update(ctx.ref, { ...data, updatedAt: now() });
  return ownProfile(ctx.identity, { ...ctx.user, ...data });
}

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
    const auth = getAuth(catalogApp());
    const decoded = await auth.verifyIdToken(token, true);
    const live = await auth.getUser(decoded.uid);
    // A still-signed token may describe the previous mailbox or a revoked role.
    if (live.disabled || !live.email || live.email !== decoded.email ||
        live.emailVerified !== (decoded.email_verified === true)) throw authenticationRequired();
    return { ...decoded, email: live.email, email_verified: live.emailVerified,
      admin: decoded.admin === true && live.customClaims?.admin === true };
  } catch (error) {
    if (["auth/argument-error", "auth/invalid-argument", "auth/invalid-id-token", "auth/id-token-expired", "auth/id-token-revoked",
      "auth/user-disabled", "auth/user-not-found"].includes(error.code)) throw authenticationRequired();
    throw error;
  }
}

function requireActive(data) {
  if (data.status !== "ACTIVE") throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa. Vui lòng liên hệ cửa hàng.");
}

function access(identity, data) {
  requireActive(data);
  const type = data.accountType || "CUSTOMER";
  if (type === "ADMIN" && identity.admin === true) return "admin";
  if (type !== "CUSTOMER") throw new Problem(403, "FORBIDDEN", "Tài khoản không đủ quyền truy cập.");
  return identity.email_verified === true ? "customer" : "pending";
}

function authorize(identity, data, admin) {
  const role = access(identity, data);
  if (role === "pending") throw new Problem(403, "EMAIL_NOT_VERIFIED", "Vui lòng vào Tài khoản để xác minh email trước khi tiếp tục.");
  if (admin && role !== "admin") throw new Problem(403, "FORBIDDEN", "Tài khoản này không có quyền quản trị.");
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
    if (old) requireActive(old);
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
    // Never promote a proposed or unverified replacement address to the official profile.
    if (identity.email_verified && (old.email !== email || old.emailKey !== emailKey)) {
      // A delayed bootstrap may arrive after another tab already changed the address.
      // Recheck inside the transaction before replacing an existing email.
      if (old.email !== email) {
        const latest = await getAuth(catalogApp()).getUser(identity.uid);
        if (latest.disabled || !latest.emailVerified || latest.email !== email) throw authenticationRequired();
      }
      Object.assign(changes, { email, emailKey });
    } else if (old.email === email && old.emailKey !== emailKey) changes.emailKey = emailKey;
    if (Object.keys(changes).length) tx.update(ref, { ...changes, updatedAt: now() });
    return { ...old, ...changes };
  });
}

export function ownProfile(identity, data) {
  const role = access(identity, data);
  if (role === "pending") return { uid: identity.uid, email: identity.email, needsVerification: true };
  return { ...profileView(identity.uid, data), isAdmin: role === "admin" };
}

export async function withAccount(identity, admin, operation) {
  const db = catalogDb();
  const ref = db.collection("users").doc(identity.uid);
  async function run() {
    return db.runTransaction(async (tx) => {
      const profile = await tx.get(ref);
      if (!profile.exists) {
        authorize(identity, { status: "ACTIVE", accountType: "CUSTOMER" }, false);
        throw new Problem(409, "PROFILE_MISSING", "Cần khởi tạo hồ sơ.");
      }
      const user = profile.data();
      authorize(identity, user, admin);
      // Repair a missed bootstrap before starting the business operation. Keep reads
      // ahead of writes in the caller's transaction and retry at most once.
      if (identity.email_verified && (user.email !== identity.email || user.emailKey !== identity.email.toLowerCase()))
        throw new Problem(409, "EMAIL_SYNC_REQUIRED", "Cần đồng bộ email. Vui lòng thử lại.");
      return operation({ db, tx, ref, user, identity });
    });
  }
  try { return await run(); } catch (error) {
    if (!["PROFILE_MISSING", "EMAIL_SYNC_REQUIRED"].includes(error.code)) throw error;
    await bootstrap(identity);
    return run();
  }
}

export function updateOwn(ctx, input) {
  const data = profileChanges(input);
  ctx.tx.update(ctx.ref, { ...data, updatedAt: now() });
  return ownProfile(ctx.identity, { ...ctx.user, ...data });
}

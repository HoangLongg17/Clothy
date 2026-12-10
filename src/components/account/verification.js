"use client";

import { EmailAuthProvider, reauthenticateWithCredential, reload, sendEmailVerification, verifyBeforeUpdateEmail } from "firebase/auth";
import { emailField, invalid, Problem } from "@/lib/account-fields.mjs";
import { privateApi } from "@/lib/private-client";

// Only a delivery hint for this browser. Never use it for access or profile writes.
const key = (uid) => "clothy:verification:" + uid;
const memory = new Map();

export function receipt(uid, email) {
  let value = memory.get(uid);
  try { value = JSON.parse(localStorage.getItem(key(uid))) ?? value; } catch {}
  if (value?.email !== email || !Number.isFinite(value.at) || Date.now() < value.at ||
      Date.now() - value.at > 86400000 || typeof value.to !== "string") return null;
  return value;
}

function remember(uid, value) {
  if (value) memory.set(uid, value);
  else memory.delete(uid);
  try {
    if (value) localStorage.setItem(key(uid), JSON.stringify(value));
    else localStorage.removeItem(key(uid));
  } catch { /* Storage may be disabled. Firebase still limits delivery. */ }
}

export const remaining = (value) => value ? Math.max(0, Math.ceil((value.at + 60000 - Date.now()) / 1000)) : 0;

export async function currentAccount(auth, emulator, expectedUid) {
  const user = auth.currentUser;
  if (!user || (expectedUid && user.uid !== expectedUid))
    throw new Problem(401, "AUTH_REQUIRED", "Vui lòng đăng nhập lại bằng email hiện tại.");
  await reload(user);
  await user.getIdToken(true);
  const me = await privateApi(emulator, "/api/me/bootstrap", { method: "POST", body: {} });
  if (auth.currentUser !== user || user.uid !== me.uid || (me.needsVerification && (user.emailVerified || user.email !== me.email)))
    throw new Problem(401, "AUTH_REQUIRED", "Thông tin đăng nhập đã thay đổi. Vui lòng đăng nhập lại.");
  if (!me.needsVerification) remember(user.uid, null);
  return me;
}

export async function sendVerification(auth, emulator, uid, change) {
  if (change) {
    const user = auth.currentUser;
    if (!user || user.uid !== uid) throw new Problem(401, "AUTH_REQUIRED", "Vui lòng đăng nhập lại.");
    emailField(change.email);
    if (!change.password) invalid("password", "Nhập mật khẩu hiện tại.");
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, change.password));
  }
  const me = await currentAccount(auth, emulator, uid);
  if (!me.needsVerification) return me;
  const wait = remaining(receipt(uid, me.email));
  if (wait) throw new Problem(429, "WAIT", "Vui lòng chờ " + wait + " giây trước khi gửi lại.");
  const to = change ? emailField(change.email) : me.email;
  auth.languageCode = "vi";
  if (change) {
    if (to.toLowerCase() === me.email.toLowerCase()) invalid("email", "Nhập địa chỉ khác email hiện tại.");
    await verifyBeforeUpdateEmail(auth.currentUser, to);
  } else {
    await sendEmailVerification(auth.currentUser);
  }
  remember(uid, { email: me.email, to, at: Date.now() });
  return me;
}

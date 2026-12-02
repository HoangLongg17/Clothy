"use client";

import { storefrontAuth, signOut } from "./firebase-client";
import { Problem } from "./account-fields.mjs";

export async function privateApi(emulator, path, options = {}) {
  const auth = await storefrontAuth(emulator);
  const user = auth.currentUser;
  if (!user) throw new Problem(401, "AUTH_REQUIRED", "Vui lòng đăng nhập.");
  for (const refresh of [false, true]) {
    let token;
    try { token = await user.getIdToken(refresh); } catch (error) {
      if (["auth/user-token-expired", "auth/user-disabled", "auth/invalid-user-token"].includes(error.code))
        throw new Problem(401, "AUTH_REQUIRED", "Phiên đã hết hạn. Vui lòng đăng nhập lại.");
      throw error;
    }
    const res = await fetch(path, { method: options.method || "GET", cache: "no-store",
      headers: { Authorization: "Bearer " + token, ...(options.body ? { "Content-Type": "application/json" } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined, signal: options.signal });
    if (auth.currentUser?.uid !== user.uid) throw new Problem(401, "AUTH_REQUIRED", "Phiên đăng nhập đã thay đổi.");
    if (res.status === 401 && !refresh) continue;
    const data = await res.json();
    if (!res.ok) throw new Problem(res.status, data.error.code, data.error.message, data.error.field);
    return data;
  }
}

export async function leaveSession(emulator) {
  await signOut(await storefrontAuth(emulator));
  window.location.replace("/");
}

export function friendlyError(err) {
  if (err instanceof Problem) return err.message;
  if (err.code === "auth/network-request-failed") return "Chưa kết nối được Firebase. Vui lòng thử lại.";
  if (err.code === "auth/too-many-requests") return "Đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.";
  if (["auth/configuration-not-found","auth/operation-not-allowed","auth/invalid-api-key"].includes(err.code)) return "Cần kiểm tra cấu hình Firebase Authentication của cửa hàng.";
  return "Chưa thể hoàn tất. Vui lòng thử lại.";
}

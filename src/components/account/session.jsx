"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { storefrontAuth, onAuthStateChanged } from "@/lib/firebase-client";
import { fullName, safeReturn } from "@/lib/account-fields.mjs";
import { friendlyError, leaveSession, privateApi, verificationUrl } from "@/lib/private-client";
import { Field, Feedback } from "./form-ui";

const Session = createContext(null);
export const useSession = () => useContext(Session);
export default function PrivateGate({ emulator, admin = false, children }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const redirect = useCallback(() => {
    const here = safeReturn(location.pathname + location.search, "/tai-khoan");
    location.replace("/tai-khoan/dang-nhap?returnTo=" + encodeURIComponent(here));
  }, []);
  const api = useCallback(async (path, options) => {
    try { return await privateApi(emulator, path, options); }
    catch (err) {
      if (err.code === "AUTH_REQUIRED") { setProfile(null); redirect(); }
      if (err.code === "ACCOUNT_LOCKED" || (admin && err.code === "FORBIDDEN")) {
        setProfile(null); setError(err);
      }
      throw err;
    }
  }, [emulator, redirect, admin]);
  useEffect(() => {
    let alive = true, unsubscribe, ticket = 0;
    async function check(user, clear) {
      const seq = ++ticket;
      if (!user) { if (alive) { setProfile(null); redirect(); } return; }
      if (clear && alive) setProfile(null);
      try {
        const me = await privateApi(emulator, "/api/me/bootstrap", { method: "POST", body: {} });
        if (alive && seq === ticket) {
          if (me.needsVerification) {
            setProfile(null);
            location.replace(verificationUrl(location.pathname + location.search));
          } else if (admin && !me.isAdmin) { setProfile(null); setError({ message: "Tài khoản này không có quyền quản trị." }); }
          else { setError(null); setProfile(me); }
        }
      } catch (err) {
        if (alive && seq === ticket) {
          setProfile(null);
          if (err.code === "AUTH_REQUIRED") redirect();
          setError({ code: err.code, field: err.field, message: friendlyError(err) });
        }
      }
    }
    let auth;
    function recheck() { if (auth && document.visibilityState === "visible") check(auth.currentUser, false); }
    storefrontAuth(emulator).then((ready) => {
      auth = ready;
      if (alive) unsubscribe = onAuthStateChanged(auth, (user) => check(user, true));
    }).catch((err) => { if (alive) setError({ message: friendlyError(err) }); });
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", recheck);
    return () => { alive = false; unsubscribe?.(); document.removeEventListener("visibilitychange", recheck); window.removeEventListener("pageshow", recheck); };
  }, [emulator, admin, attempt, redirect]);
  async function logout() {
    try { await leaveSession(emulator); } catch (err) { setError({ message: friendlyError(err) }); }
  }
  async function recover(e) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get("displayName");
    setSaving(true);
    try {
      await privateApi(emulator, "/api/me/bootstrap", { method: "POST", body: { displayName: fullName(name) } });
      setError(null); setAttempt((n) => n + 1);
    } catch (err) { setError({ code: err.code === "ACCOUNT_LOCKED" ? err.code : "NAME_REQUIRED", field: err.field, message: friendlyError(err) }); }
    finally { setSaving(false); }
  }
  if (error || !profile) return <section className="gate-panel" aria-live="polite">
    {!error ? <p>Đang kiểm tra tài khoản…</p> : <>
      <h1>{error.code === "NAME_REQUIRED" ? "Hoàn tất hồ sơ" : "Truy cập tài khoản"}</h1>
      {error.code === "NAME_REQUIRED" ? <form className="stack-form" onSubmit={recover}>
        <Field name="displayName" label="Họ và tên" required autoComplete="name" error={error} />
        <button className="button" disabled={saving}>Lưu hồ sơ</button>
      </form> : <><Feedback error={error}/><button className="secondary-btn" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Thử lại</button></>}
      <div className="action-links"><Link href="/">Về cửa hàng</Link><button type="button" onClick={logout}>Đăng xuất</button></div>
    </>}
  </section>;
  return <Session.Provider value={{ profile, setProfile, api, logout }}>{children}</Session.Provider>;
}

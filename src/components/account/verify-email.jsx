"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { safeReturn } from "@/lib/account-fields.mjs";
import { storefrontAuth } from "@/lib/firebase-client";
import { friendlyError, leaveSession } from "@/lib/private-client";
import { Field, Feedback } from "./form-ui";
import { PasswordField } from "./password-fields";
import { currentAccount, receipt, remaining, sendVerification } from "./verification";

const notYet = "Email của bạn chưa được xác minh. Vui lòng kiểm tra hộp thư và thử lại.";
const initialErrors = {
  send: "Tài khoản đã tạo. Chưa xác nhận được việc gửi thư. Hãy kiểm tra hộp thư hoặc gửi lại bên dưới.",
  limit: "Firebase đang giới hạn số lần gửi. Vui lòng chờ rồi thử lại.",
};

function problem(err) {
  if (["auth/invalid-credential", "auth/wrong-password", "auth/invalid-login-credentials"].includes(err.code))
    return { field: "password", message: "Mật khẩu hiện tại chưa đúng." };
  return { field: err.field, message: friendlyError(err) };
}

export default function VerifyEmail({ emulator, returnTo, issue }) {
  const target = safeReturn(returnTo, "/tai-khoan");
  const login = "/tai-khoan/dang-nhap?returnTo=" + encodeURIComponent(target);
  const [me, setMe] = useState(null);
  const [sent, setSent] = useState(null);
  const [wait, setWait] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(() => Object.hasOwn(initialErrors, issue) ? { message: initialErrors[issue] } : null);
  const changing = sent && sent.to !== me?.email;

  useEffect(() => {
    let active = true;
    const url = new URL(location.href);
    if (url.searchParams.has("issue")) {
      url.searchParams.delete("issue");
      history.replaceState(history.state, "", url.pathname + url.search);
    }
    async function load() {
      try {
        const auth = await storefrontAuth(emulator);
        const account = await currentAccount(auth, emulator);
        if (!active) return;
        if (!account.needsVerification) { location.replace(target); return; }
        const last = receipt(account.uid, account.email);
        setMe(account); setSent(last); setWait(remaining(last));
      } catch (err) { if (active) setError(problem(err)); }
      finally { if (active) setBusy(false); }
    }
    load();
    return () => { active = false; };
  }, [emulator, target]);

  useEffect(() => {
    if (!sent) return;
    const timer = setInterval(() => {
      const left = remaining(sent);
      setWait(left);
      if (!left) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [sent]);

  async function run(action, change) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      if (action === "logout") { await leaveSession(emulator); return; }
      const auth = await storefrontAuth(emulator);
      const account = action === "check" ? await currentAccount(auth, emulator, me?.uid)
        : await sendVerification(auth, emulator, me.uid, change);
      if (!account.needsVerification) { location.replace(target); return; }
      setMe(account);
      const last = receipt(account.uid, account.email);
      setSent(last); setWait(remaining(last));
      if (action === "check") setError({ message: notYet });
      else setEditing(false);
    } catch (err) {
      if (err.code === "ACCOUNT_LOCKED" || err.code === "FORBIDDEN") { setMe(null); setEditing(false); }
      setError(problem(err));
    } finally { setBusy(false); }
  }

  function changeAddress(event) {
    event.preventDefault();
    run("send", Object.fromEntries(new FormData(event.currentTarget)));
  }
  function toggle() { setEditing(!editing); setError(null); }
  const delay = wait ? " (" + wait + " giây)" : "";
  return <section className="auth-card verify-card">
    <h1>{editing ? "Thay đổi email" : "Xác minh email của bạn"}</h1>
    {!me ? <div className="stack-form">
      {busy && <p>Đang kiểm tra tài khoản…</p>}
      <Feedback error={error}/>
      <button className="secondary-btn" disabled={busy} onClick={() => run("check")}>Thử lại</button>
    </div> : editing ? <form className="stack-form" noValidate onSubmit={changeAddress}>
      <p>Email đăng nhập hiện tại là <strong>{me.email}</strong>. Địa chỉ mới chỉ có hiệu lực sau khi bạn xác minh.</p>
      <Field name="email" label="Email mới" type="email" autoComplete="email" maxLength={254} required
        defaultValue={changing ? sent.to : ""} error={error}/>
      <PasswordField label="Mật khẩu hiện tại" autoComplete="current-password" error={error}/>
      <Feedback error={error?.field ? null : error}/>
      <button className="button" disabled={busy || wait > 0}>Gửi liên kết đến email mới{delay}</button>
      <button className="secondary-btn" type="button" onClick={toggle} disabled={busy}>Quay lại</button>
    </form> : <div className="stack-form">
      {changing ? <>
        <p role="status">Đã yêu cầu xác minh <strong>{sent.to}</strong>. Firebase chỉ gửi thư nếu địa chỉ này chưa được sử dụng.</p>
        <p>Email đăng nhập hiện tại là <strong>{me.email}</strong>. Sau khi xác nhận, hãy đăng nhập lại bằng địa chỉ mới nếu phiên hết hạn.</p>
      </> : <p role="status">{sent ? "Chúng tôi đã gửi liên kết xác minh đến " : "Email cần xác minh là "}<strong>{me.email}</strong>.</p>}
      <p className="muted">Kiểm tra hộp thư đến và thư rác, mở liên kết rồi quay lại đây. Nếu chưa nhận được thư hoặc liên kết hết hạn, hãy yêu cầu gửi lại.</p>
      <Feedback error={error}/>
      <button className="button" disabled={busy} onClick={() => run("check")}>Tôi đã xác minh email</button>
      <button className="secondary-btn" disabled={busy || wait > 0}
        onClick={() => changing ? toggle() : run("send")}>Gửi lại email xác minh{delay}</button>
      <div className="action-links"><button disabled={busy} onClick={toggle}>Nhập sai email? Thay đổi email</button></div>
    </div>}
    <div className="action-links"><Link href={login}>Đăng nhập lại</Link>
      <button disabled={busy} onClick={() => run("logout")}>Đăng xuất</button></div>
  </section>;
}

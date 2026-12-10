"use client";

import Link from "next/link";
import { useState } from "react";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile } from "firebase/auth";
import { Icon } from "@/components/shop-ui";
import { storefrontAuth } from "@/lib/firebase-client";
import { emailField, fullName, invalid, Problem, registration, safeReturn } from "@/lib/account-fields.mjs";
import { privateApi, friendlyError, verificationUrl } from "@/lib/private-client";
import { Field, Feedback } from "./form-ui";
import { checkNewPassword, PasswordField, PasswordFields } from "./password-fields";
import { sendVerification } from "./verification";

const headings = { login: "Đăng nhập", register: "Tạo tài khoản", reset: "Đặt lại mật khẩu", complete: "Hoàn tất hồ sơ" };
export default function AuthPage({ mode, returnTo, emulator }) {
  const [valid, setValid] = useState(false);
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const current = complete ? "complete" : mode;
  const target = safeReturn(returnTo);
  const suffix = returnTo ? "?returnTo=" + encodeURIComponent(target) : "";
  const fromProduct = target.startsWith("/san-pham/") && new URL(target, "https://clothy.invalid").searchParams;
  const size = fromProduct && fromProduct.get("size");
  const color = fromProduct && fromProduct.get("color");
  const colors = { den: "Đen", trang: "Trắng", nau: "Nâu", xanh: "Xanh" };
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const form = e.currentTarget;
    setBusy(true); setError(null); setNotice("");
    let created = false;
    try {
      if (current === "register") registration(values);
      if (current === "complete") fullName(values.displayName);
      if (current !== "complete") values.email = emailField(values.email);
      if (current === "login" && !values.password) invalid("password", "Nhập mật khẩu.");
      const auth = await storefrontAuth(emulator);
      auth.languageCode = "vi";
      if (current === "reset") {
        try { await sendPasswordResetEmail(auth, values.email); }
        catch (err) { if (err.code !== "auth/user-not-found") throw err; }
        setNotice("Đã tiếp nhận yêu cầu. Nếu email đã đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu.");
        return;
      }
      if (current === "register") {
        await checkNewPassword(auth, values.password, values.confirm);
        const result = await createUserWithEmailAndPassword(auth, values.email, values.password);
        created = true;
        await updateProfile(result.user, { displayName: fullName(values.displayName) });
        await result.user.getIdToken(true);
      } else if (current === "login") {
        await signInWithEmailAndPassword(auth, values.email, values.password);
      }
      const me = await privateApi(emulator, "/api/me/bootstrap", { method: "POST", body: current === "login" ? {} : { displayName: values.displayName } });
      if (me.needsVerification) {
        const url = verificationUrl(returnTo);
        if (current === "register" || current === "complete") {
          try { await sendVerification(auth, emulator, me.uid); }
          catch (err) {
            const issue = err.code === "auth/too-many-requests" ? "limit" : "send";
            window.location.replace(url + "&issue=" + issue);
            return;
          }
        }
        window.location.replace(url);
        return;
      }
      window.location.replace(target);
    } catch (err) {
      if (err.code === "NAME_REQUIRED" || (created && !(err instanceof Problem))) {
        setComplete(true); setNotice("Đã tạo tài khoản đăng nhập. Xác nhận họ tên để hoàn tất hồ sơ."); return;
      }
      let message = friendlyError(err), field = err.field;
      if (["auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found", "auth/user-disabled"].includes(err.code)) {
        message = "Email hoặc mật khẩu chưa đúng.";
      } else if (err.code === "auth/email-already-in-use") { message = "Email đã được đăng ký."; field = "email"; }
      else if (["auth/weak-password", "auth/password-does-not-meet-requirements"].includes(err.code)) { message = "Mật khẩu chưa đáp ứng chính sách của cửa hàng."; field = "password"; }
      else if (err.code === "auth/invalid-email") { message = "Địa chỉ email không hợp lệ."; field = "email"; }
      if (created && err.status >= 500) { setComplete(true); message = "Đăng ký đã thành công. Xác nhận họ tên để thử lưu hồ sơ lại."; }
      setError({ field, message });
      form.elements.namedItem(field || "")?.focus?.();
    } finally { setBusy(false); }
  }
  return <div className="auth-stage"><section className="auth-card">
    <h1>{current === "reset" && notice ? "Kiểm tra email" : headings[current]}</h1>
    {current === "login" && <p className="form-intro">{fromProduct && size && color ? "Đăng nhập để tiếp tục thêm sản phẩm size " + size + ", màu " + (Object.hasOwn(colors, color) ? colors[color] : color) + " vào giỏ." : "Đăng nhập để xem hồ sơ và đơn mua của bạn."}</p>}
    {current === "reset" && notice && <p role="status" className="form-intro">{notice}</p>}
    {current === "reset" && !notice && <p className="form-intro">Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu. Mật khẩu mới cần từ 8–64 ký tự, có chữ hoa A–Z và ký tự đặc biệt như ! hoặc @.</p>}
    {!(current === "reset" && notice) && <form onSubmit={submit} noValidate className="stack-form">
      {(current === "register" || current === "complete") && <Field name="displayName" label="Họ và tên" autoComplete="name" required maxLength={80} error={error} />}
      {current !== "complete" && <Field name="email" label="Email" placeholder="ban@example.com" type="email" autoComplete="email" required maxLength={254} error={error} />}
      {current === "login" && <PasswordField autoComplete="current-password" error={error}/>}
      {current === "register" && <PasswordFields error={error} onValid={(ok) => { setValid(ok); setError(null); }}/>}
      {current === "login" && <Link className="auth-forgot" href={"/tai-khoan/quen-mat-khau" + suffix}>Quên mật khẩu? <Icon name="right"/></Link>}
      <Feedback message={notice} error={error?.field ? null : error} />
      <button className="button" disabled={busy || (current === "register" && !valid)}>{busy ? "Đang xử lý…" : current === "reset" ? "Gửi hướng dẫn" : current === "register" ? "Đăng ký" : headings[current]}<Icon name="right"/></button>
    </form>}
    {current === "login" && error && <p className="muted">Nếu vừa xác minh địa chỉ mới, hãy đăng nhập bằng địa chỉ đó.</p>}
    <p className="auth-bottom">{current === "login" ? <Link href={"/tai-khoan/dang-ky" + suffix}>Tạo tài khoản mới <Icon name="right"/></Link> :
      <Link href={"/tai-khoan/dang-nhap" + suffix}>Quay lại đăng nhập</Link>}</p>
  </section></div>;
}

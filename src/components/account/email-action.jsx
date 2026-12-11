"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { applyActionCode, checkActionCode, confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";
import { storefrontAuth } from "@/lib/firebase-client";
import { friendlyError } from "@/lib/private-client";
import { Feedback } from "./form-ui";
import { checkNewPassword, PasswordFields } from "./password-fields";

const titles = {
  PASSWORD_RESET: "Đặt lại mật khẩu",
  VERIFY_EMAIL: "Xác minh email",
  VERIFY_AND_CHANGE_EMAIL: "Xác nhận email mới",
  RECOVER_EMAIL: "Khôi phục email",
  REVERT_SECOND_FACTOR_ADDITION: "Hủy thêm phương thức xác thực",
};

// Optional Firebase template action URL. Trust the operation returned by Auth,
// never the mode, apiKey or continueUrl supplied in a link.
export default function EmailAction({ emulator }) {
  const code = useRef(null);
  const [action, setAction] = useState(null);
  const [valid, setValid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const reset = action?.operation === "PASSWORD_RESET";
  const verify = ["VERIFY_EMAIL", "VERIFY_AND_CHANGE_EMAIL"].includes(action?.operation);

  useEffect(() => {
    let active = true;
    if (code.current === null) {
      code.current = new URLSearchParams(location.search).get("oobCode") || "";
      history.replaceState(history.state, "", location.pathname);
    }
    async function inspect() {
      try {
        if (!code.current) throw { code: "auth/invalid-action-code" };
        const auth = await storefrontAuth(emulator);
        const info = await checkActionCode(auth, code.current);
        if (!Object.hasOwn(titles, info.operation)) throw { code: "auth/invalid-action-code" };
        if (info.operation === "PASSWORD_RESET") await verifyPasswordResetCode(auth, code.current);
        if (active) setAction(info);
      } catch (err) { if (active) setError({ message: friendlyError(err) }); }
    }
    inspect();
    return () => { active = false; };
  }, [emulator]);

  async function submit(event) {
    event.preventDefault();
    if (busy || done || !action) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError(null);
    try {
      const auth = await storefrontAuth(emulator);
      if (reset) {
        const password = fields.get("password");
        await checkNewPassword(auth, password, fields.get("confirm"));
        await confirmPasswordReset(auth, code.current, password);
      } else await applyActionCode(auth, code.current);
      code.current = "";
      setDone(true);
    } catch (err) { setError({ field: err.field, message: friendlyError(err) }); }
    finally { setBusy(false); }
  }
  return <section className="auth-card verify-card">
    <h1>{action ? titles[action.operation] : "Liên kết tài khoản"}</h1>
    {!action && !error && <p>Đang kiểm tra liên kết…</p>}
    {done ? <p role="status">{reset ? "Đã đặt mật khẩu mới. Hãy đăng nhập lại." : verify
      ? "Đã xác minh. Quay lại cửa sổ đăng ký và chọn Tôi đã xác minh email, hoặc đăng nhập bằng email đã xác minh."
      : "Đã xử lý yêu cầu khôi phục. Hãy đặt lại mật khẩu nếu bạn không thực hiện thay đổi trước đó."}</p>
      : action && <form className="stack-form" onSubmit={submit} noValidate>
        <p>Chỉ tiếp tục nếu chính bạn yêu cầu thao tác này cho <strong>{action.data.email}</strong>.</p>
        {reset && <PasswordFields label="Mật khẩu mới" error={error} onValid={(ok) => { setValid(ok); setError(null); }}/>}
        <button className="button" disabled={busy || (reset && !valid)}>{reset ? "Lưu mật khẩu mới" : titles[action.operation]}</button>
      </form>}
    <Feedback error={error?.field ? null : error}/>
    <div className="action-links">
      <Link href="/tai-khoan/dang-nhap">Đăng nhập</Link>
      {(!action || verify) && <Link href="/tai-khoan/xac-minh-email">Kiểm tra xác minh</Link>}
      {(!verify || error) && <Link href="/tai-khoan/quen-mat-khau">Yêu cầu đặt lại mật khẩu</Link>}
    </div>
  </section>;
}

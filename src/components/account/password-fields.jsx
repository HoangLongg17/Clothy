"use client";

import { useState } from "react";
import { validatePassword } from "firebase/auth";
import { invalid, newPassword, passwordChecks, passwordHint } from "@/lib/account-fields.mjs";
import { Field } from "./form-ui";

export async function checkNewPassword(auth, password, confirm) {
  newPassword(password, confirm);
  const policy = await validatePassword(auth, password);
  if (!policy.isValid) {
    invalid("password", policy.containsNonAlphanumericCharacter === false
      ? "Firebase chưa chấp nhận ký tự đặc biệt này. Hãy thêm !, @ hoặc #."
      : "Mật khẩu chưa đáp ứng chính sách Firebase hiện tại của cửa hàng.");
  }
}

export function PasswordField({ label = "Mật khẩu", ...props }) {
  const [show, setShow] = useState(false);
  return <div className="password-control">
    <Field name="password" label={label} required {...props} type={show ? "text" : "password"}/>
    <button type="button" aria-pressed={show}
      aria-label={"Hi\u1ec7n " + label.toLowerCase()}
      onClick={() => setShow(!show)}>
      <svg width="20" height="20" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/>
        <circle cx="12" cy="12" r="3"/>
        {show && <path d="M3 3l18 18"/>}
      </svg>
    </button>
  </div>;
}

export function PasswordFields({ error, onValid, label }) {
  const [values, setValues] = useState({ password: "", confirm: "" });
  function change(event) {
    const next = { ...values, [event.target.name]: event.target.value };
    setValues(next);
    onValid(passwordChecks(next.password, next.confirm).every((item) => item.ok));
  }
  return <>
    <PasswordField label={label} autoComplete="new-password" value={values.password} onChange={change} error={error} hint={passwordHint}/>
    <PasswordField name="confirm" label="Xác nhận mật khẩu" placeholder="Nhập lại mật khẩu"
      autoComplete="new-password" value={values.confirm} onChange={change} error={error}/>
    <ul className="password-checks" aria-live="polite">
      {passwordChecks(values.password, values.confirm).map(({ label, ok }) =>
        <li key={label} data-met={ok}><span aria-hidden="true">{ok ? "✓" : "○"}</span> {label}
          <span className="password-sr">{ok ? " đã đạt" : " chưa đạt"}</span></li>)}
    </ul>
  </>;
}

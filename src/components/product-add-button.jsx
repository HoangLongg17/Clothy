"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmCartAddition, prepareCartAddition } from "@/app/(shop)/san-pham/[slug]/actions";
import { Icon } from "./shop-ui";

export default function ProductAddButton({ slug, name, variant, emulator, busy, setBusy }) {
  const router = useRouter();
  const login = useRef(null);
  const pending = useRef(null);
  const submitting = useRef(false);
  const [feedback, setFeedback] = useState(null);
  const [loginError, setLoginError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const available = variant && variant.stock > 0;
  const message = feedback?.sku === variant?.id ? feedback?.text : "";

  function setMessage(text) {
    setFeedback({ sku: variant?.id, text });
  }

  useEffect(() => {
    let mounted = true;
    let unsubscribe;
    async function watchSession() {
      const { storefrontAuth, onAuthStateChanged } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      if (mounted) unsubscribe = onAuthStateChanged(auth, (user) => setSignedIn(Boolean(user)));
    }
    // Catalog browsing remains available if the authentication service is offline.
    watchSession().catch(() => {});
    return () => { mounted = false; unsubscribe?.(); };
  }, [emulator]);

  async function add() {
    if (!available || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { storefrontAuth } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      const user = auth.currentUser;
      if (!user) {
        const response = await fetch("/api/products/" + slug, { cache: "no-store" });
        if (!response.ok && response.status !== 404) throw new Error("Unavailable");
        const fresh = response.ok && (await response.json()).variants.find((v) => v.id === variant.id);
        if (!fresh || fresh.stock !== variant.stock) {
          setMessage("Tồn kho đã thay đổi. Vui lòng kiểm tra lại lựa chọn.");
          router.refresh();
          return;
        }
        setLoginError("");
        login.current.showModal();
        return;
      }
      const token = await user.getIdToken();
      let request = pending.current;
      if (!request || request.uid !== user.uid || request.sku !== variant.id) {
        const state = await prepareCartAddition(token);
        if (!state.ok) {
          setMessage(state.message);
          if (state.code === "AUTH_REQUIRED") login.current.showModal();
          return;
        }
        request = { uid: user.uid, sku: variant.id, revision: state.revision };
        pending.current = request;
      }
      const result = await confirmCartAddition(token, slug, request.sku, request.revision, variant.stock);
      if (result.code !== "RETRY") pending.current = null;
      if (!result.ok) {
        setMessage(result.message);
        if (result.code === "AUTH_REQUIRED") login.current.showModal();
        if (["UNAVAILABLE", "STOCK_CHANGED", "LIMIT"].includes(result.code)) router.refresh();
        return;
      }
      setMessage(`Đã thêm ${name} · ${variant.size} / ${variant.colorName}. Trong giỏ có ${result.quantity} chiếc loại này.`);
    } catch {
      setMessage("Chưa nhận được xác nhận. Bạn có thể thử lại.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setLoginError("");
    try {
      const { storefrontAuth, signInWithEmailAndPassword } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      await signInWithEmailAndPassword(auth, data.get("email").trim(), data.get("password"));
      login.current.close();
      setMessage("Đã đăng nhập. Chọn Thêm vào giỏ để xác nhận lựa chọn của bạn.");
      router.refresh();
    } catch (error) {
      const serviceErrors = {
        "auth/network-request-failed": "Chưa kết nối được dịch vụ đăng nhập. Vui lòng thử lại.",
        "auth/operation-not-allowed": "Cửa hàng chưa bật đăng nhập bằng email và mật khẩu.",
        "auth/configuration-not-found": "Cửa hàng chưa cấu hình dịch vụ đăng nhập.",
        "auth/too-many-requests": "Đã thử đăng nhập nhiều lần. Vui lòng thử lại sau.",
      };
      setLoginError(serviceErrors[error.code] ?? "Chưa thể đăng nhập. Vui lòng kiểm tra email và mật khẩu.");
    } finally {
      form.elements.password.value = "";
      setBusy(false);
    }
  }

  async function leaveAccount() {
    setBusy(true);
    try {
      const { storefrontAuth, signOut } = await import("@/lib/firebase-client");
      await signOut(await storefrontAuth(emulator));
      pending.current = null;
      setMessage("Đã đăng xuất.");
    } catch {
      setMessage("Chưa thể đăng xuất. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="button add-product" type="button" name="variantId" value={variant?.id ?? ""}
      disabled={!available || busy} onClick={add}>
      {busy ? "Đang xử lý…" : available ? "Thêm vào giỏ" : "Hết hàng"}{available && <Icon name="bag" />}
    </button>
    <div className="purchase-feedback" role="status">{message}</div>
    {signedIn && <button type="button" className="account-switch text-link" onClick={leaveAccount} disabled={busy}>Đăng xuất</button>}
    <dialog ref={login} className="product-dialog" aria-labelledby="purchase-login-title"
      onClose={() => { login.current.querySelector("form").reset(); setLoginError(""); }}>
      <h2 id="purchase-login-title">Đăng nhập</h2>
      {variant && <p>Đăng nhập để thêm {name}, size {variant.size}, màu {variant.colorName} vào giỏ.</p>}
      <form onSubmit={signIn} className="purchase-login">
        <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
        <label>Mật khẩu<input type="password" name="password" autoComplete="current-password" required /></label>
        {loginError && <p role="alert">{loginError}</p>}
        <button className="button" disabled={busy}>Đăng nhập</button>
        <button className="text-link" type="button" onClick={() => login.current.close()}>Quay lại sản phẩm</button>
      </form>
    </dialog>
  </>;
}

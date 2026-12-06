// src/components/checkout-view.jsx
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Breadcrumbs, Icon, Price } from "./shop-ui";
import { friendlyError, privateApi } from "@/lib/private-client";

const COUPON_STORAGE_KEY = "clothy_pending_coupon";
const PENDING_TX_KEY = "clothy_pending_order_tx";

export default function CheckoutView({ emulator }) {
  const router = useRouter();
  const [authState, setAuthState] = useState("checking"); // checking | guest | ready
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [shipTo, setShipTo] = useState({ recipientName: "", phone: "", address: "" });
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [fieldErrors, setFieldErrors] = useState({});
  const [alertMessage, setAlertMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recoveryState, setRecoveryState] = useState("idle");
  const [recoveryUid, setRecoveryUid] = useState("");

  const loadInitial = useCallback(async ({ preserveAlert = false } = {}) => {
    if (!preserveAlert) setAlertMessage("");
    setQuote(null);
    setQuoteLoading(true);
    const savedCoupon =
      typeof window !== "undefined" ? window.sessionStorage.getItem(COUPON_STORAGE_KEY) || "" : "";
    try {
      const [meData, quoteData] = await Promise.all([
        privateApi(emulator, "/api/me"),
        privateApi(emulator, "/api/checkout/quote", {
          method: "POST",
          body: { couponCode: savedCoupon || null },
        }),
      ]);

      setQuote(quoteData);
      setShipTo((prev) => ({
        recipientName: prev.recipientName || meData?.profile?.displayName || "",
        phone: prev.phone || meData?.profile?.phone || "",
        address: prev.address || meData?.profile?.address || "",
      }));
    } catch (err) {
      if (err.code === "EMPTY_CART") {
        setQuote({ empty: true, items: [] });
      } else {
        setAlertMessage(friendlyError(err, "Chưa thể tải thông tin thanh toán."));
      }
    } finally {
      setQuoteLoading(false);
    }
  }, [emulator]);

  const recoverPendingOrder = useCallback(async (uid) => {
    let savedTx = null;
    try {
      savedTx = JSON.parse(sessionStorage.getItem(PENDING_TX_KEY) || "null");
    } catch {
      sessionStorage.removeItem(PENDING_TX_KEY);
    }

    const requestId = savedTx?.uid === uid && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(savedTx.requestId || "")
      ? savedTx.requestId
      : null;

    if (!requestId) {
      setRecoveryState("idle");
      loadInitial();
      return;
    }

    setRecoveryUid(uid);
    setRecoveryState("checking");
    setQuote(null);
    setQuoteLoading(true);

    try {
      const result = await privateApi(
        emulator,
        `/api/me/checkout-requests/${encodeURIComponent(requestId)}`
      );
      if (!result?.orderId) {
        throw new Error("Kết quả tra cứu đơn hàng không hợp lệ.");
      }

      const { storefrontAuth } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      if (auth.currentUser?.uid !== uid) return;

      sessionStorage.removeItem(PENDING_TX_KEY);
      sessionStorage.removeItem(COUPON_STORAGE_KEY);
      router.replace(`/tai-khoan/don-hang/${encodeURIComponent(result.orderId)}?created=1`);
    } catch (err) {
      if (err.status === 404) {
        setRecoveryState("idle");
        loadInitial();
        return;
      }
      setRecoveryState("error");
      setQuoteLoading(false);
      setAlertMessage("Chưa thể xác minh kết quả đặt hàng. Vui lòng thử kiểm tra lại trước khi đặt đơn tiếp.");
    }
  }, [emulator, loadInitial, router]);

  useEffect(() => {
    let mounted = true;
    let unsubscribe;
    let fetchedForUid = null;

    async function watch() {
      const { storefrontAuth, onAuthStateChanged } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      if (!mounted) return;
      unsubscribe = onAuthStateChanged(auth, (user) => {
        if (!mounted) return;
        if (!user) {
          fetchedForUid = null;
          setAuthState("guest");
          setQuote(null);
        } else {
          setAuthState("ready");
          if (fetchedForUid !== user.uid) {
            fetchedForUid = user.uid;
            recoverPendingOrder(user.uid);
          }
        }
      });
    }
    watch().catch(() => setAuthState("guest"));
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [emulator, recoverPendingOrder]);

  function validateClient() {
    const errs = {};
    if (shipTo.recipientName.trim().length < 2 || shipTo.recipientName.trim().length > 80) {
      errs.recipientName = "Vui lòng nhập họ tên người nhận (2–80 ký tự).";
    }
    if (!/^0\d{9}$/.test(shipTo.phone.trim())) {
      errs.phone = "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.";
    }
    if (shipTo.address.trim().length < 10 || shipTo.address.trim().length > 250) {
      errs.address = "Vui lòng nhập địa chỉ giao hàng (10–250 ký tự).";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleConfirmOrder(e) {
    e.preventDefault();
    if (!quote || quote.empty || submitting) return;
    if (!validateClient()) return;

    setSubmitting(true);
    setAlertMessage("");

    try {
      const { storefrontAuth } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      const uid = auth.currentUser?.uid;

      const payload = {
        cartRevision: quote.cartRevision,
        paymentMethod,
        couponCode: quote.coupon?.code || undefined,
        shipTo: {
          recipientName: shipTo.recipientName.trim(),
          phone: shipTo.phone.trim(),
          address: shipTo.address.trim(),
        },
        expected: {
          items: quote.items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
          })),
          subtotal: quote.subtotal,
          discount: quote.discount,
          shippingFee: quote.shippingFee,
          grandTotal: quote.grandTotal,
        },
      };

      const hashPreview = JSON.stringify({ uid, payload });
      let savedTx = null;
      try {
        savedTx = JSON.parse(sessionStorage.getItem(PENDING_TX_KEY) || "null");
      } catch {
        savedTx = null;
      }

      const requestId =
        savedTx && savedTx.uid === uid && savedTx.sig === hashPreview && savedTx.requestId
          ? savedTx.requestId
          : crypto.randomUUID();

      sessionStorage.setItem(
        PENDING_TX_KEY,
        JSON.stringify({ uid, sig: hashPreview, requestId })
      );

      const created = await privateApi(emulator, "/api/orders", {
        method: "POST",
        body: { requestId, ...payload },
      });

      const newOrderId =
        created?.orderId ||
        created?.id ||
        created?.order?.id ||
        created?.body?.orderId ||
        created?.body?.id;

      sessionStorage.removeItem(PENDING_TX_KEY);
      sessionStorage.removeItem(COUPON_STORAGE_KEY);

      if (newOrderId) {
        router.push(`/tai-khoan/don-hang/${encodeURIComponent(newOrderId)}?created=1`);
      } else {
        router.push("/tai-khoan/don-hang");
      }
    } catch (err) {
      if (err.field) {
        setFieldErrors((prev) => ({ ...prev, [err.field]: err.message }));
      }
      setAlertMessage(friendlyError(err));
      if (["CART_CHANGED", "PRICE_OR_CART_CHANGED", "STOCK_CHANGED", "COUPON_INVALID"].includes(err.code)) {
        sessionStorage.removeItem(PENDING_TX_KEY);
        await loadInitial({ preserveAlert: true });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (authState === "checking") {
    return (
      <main id="main" className="shell checkout-page">
        <p className="loading-state">Đang chuẩn bị trang thanh toán…</p>
      </main>
    );
  }

  if (authState === "guest") {
    return (
      <main id="main" className="shell checkout-page">
        <Breadcrumbs items={[{ name: "Giỏ hàng", href: "/gio-hang" }, { name: "Thanh toán" }]} />
        <h1>Thanh toán</h1>
        <div className="cart-empty">
          <h2>Vui lòng đăng nhập để thanh toán</h2>
          <p>Đăng nhập tài khoản khách hàng để xác nhận thông tin giao nhận và đặt đơn.</p>
          <Link className="button" href="/tai-khoan/dang-nhap?returnTo=%2Fthanh-toan">
            Đăng nhập
          </Link>
        </div>
      </main>
    );
  }

  if (recoveryState === "checking") {
    return (
      <main id="main" className="shell checkout-page">
        <p className="loading-state">Đang kiểm tra kết quả đặt hàng…</p>
      </main>
    );
  }

  if (recoveryState === "error") {
    return (
      <main id="main" className="shell checkout-page">
        <Breadcrumbs items={[{ name: "Giỏ hàng", href: "/gio-hang" }, { name: "Thanh toán" }]} />
        <h1>Kiểm tra kết quả đặt hàng</h1>
        <div className="cart-empty">
          <p role="alert" className="form-alert">{alertMessage}</p>
          <button type="button" className="button" onClick={() => recoverPendingOrder(recoveryUid)}>
            Thử kiểm tra lại
          </button>
        </div>
      </main>
    );
  }

  if (quote?.empty) {
    return (
      <main id="main" className="shell checkout-page">
        <Breadcrumbs items={[{ name: "Giỏ hàng", href: "/gio-hang" }, { name: "Thanh toán" }]} />
        <h1>Thanh toán</h1>
        <div className="cart-empty">
          <h2>Giỏ hàng đang trống</h2>
          <p>Chọn sản phẩm trước khi tiến hành thanh toán.</p>
          <Link className="button" href="/danh-muc">
            Khám phá sản phẩm
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="shell checkout-page">
      <Breadcrumbs items={[{ name: "Giỏ hàng", href: "/gio-hang" }, { name: "Thanh toán" }]} />
      <h1>Thanh toán</h1>

      {alertMessage && (
        <p className="form-alert" role="alert" style={{ marginBottom: 20 }}>
          {alertMessage}
        </p>
      )}

      {!quote ? (
        quoteLoading ? (
          <p className="loading-state">Đang tính toán đơn hàng…</p>
        ) : (
          <div className="cart-empty">
            <h2>Chưa thể tải bản xem trước đơn hàng</h2>
            <div>
              <button type="button" className="button" onClick={loadInitial}>Thử lại</button>{" "}
              <Link className="text-link" href="/gio-hang">Quay lại giỏ hàng</Link>
            </div>
          </div>
        )
      ) : (
        <form className="checkout-layout" onSubmit={handleConfirmOrder} noValidate>
          <div className="checkout-left">
            <section className="checkout-block" aria-labelledby="ship-heading">
              <h2 id="ship-heading" className="checkout-section-title">Thông tin người nhận</h2>
              <div className="checkout-grid-2">
                <div className="checkout-field">
                  <label htmlFor="ship-name">Họ và tên</label>
                  <input
                    id="ship-name"
                    type="text"
                    value={shipTo.recipientName}
                    aria-invalid={Boolean(fieldErrors.recipientName)}
                    onChange={(e) => setShipTo({ ...shipTo, recipientName: e.target.value })}
                  />
                  {fieldErrors.recipientName && (
                    <small className="field-error">{fieldErrors.recipientName}</small>
                  )}
                </div>

                <div className="checkout-field">
                  <label htmlFor="ship-phone">Số điện thoại</label>
                  <input
                    id="ship-phone"
                    type="tel"
                    placeholder="0900 000 123"
                    value={shipTo.phone}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    onChange={(e) => setShipTo({ ...shipTo, phone: e.target.value })}
                  />
                  {fieldErrors.phone && (
                    <small className="field-error">{fieldErrors.phone}</small>
                  )}
                </div>
              </div>

              <div className="checkout-field" style={{ marginTop: 18 }}>
                <label htmlFor="ship-address">Địa chỉ giao hàng</label>
                <input
                  id="ship-address"
                  type="text"
                  placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố"
                  value={shipTo.address}
                  aria-invalid={Boolean(fieldErrors.address)}
                  onChange={(e) => setShipTo({ ...shipTo, address: e.target.value })}
                />
                {fieldErrors.address && (
                  <small className="field-error">{fieldErrors.address}</small>
                )}
              </div>
            </section>

            <section className="checkout-block" aria-labelledby="pay-heading">
              <h2 id="pay-heading" className="checkout-section-title">Phương thức thanh toán</h2>
              <div className="payment-options">
                <label className={paymentMethod === "COD" ? "pay-card active" : "pay-card"}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="COD"
                    checked={paymentMethod === "COD"}
                    onChange={() => setPaymentMethod("COD")}
                  />
                  <div>
                    <strong>Thanh toán khi nhận hàng</strong>
                    <p>Trả tiền khi nhận sản phẩm.</p>
                  </div>
                </label>

                <label className={paymentMethod === "BANK_SIM" ? "pay-card active" : "pay-card"}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="BANK_SIM"
                    checked={paymentMethod === "BANK_SIM"}
                    onChange={() => setPaymentMethod("BANK_SIM")}
                  />
                  <div>
                    <strong>Chuyển khoản mô phỏng</strong>
                    <p>Dùng mã DEMO để đối chiếu trong đồ án.</p>
                  </div>
                </label>
              </div>
            </section>
          </div>

          <aside className="checkout-right">
            <div className="checkout-items-card">
              {quote.items.map((item) => (
                <div className="checkout-mini-item" key={item.variantId}>
                  <Image
                    src={`/images/${item.image.file}`}
                    alt={item.image.alt || item.productName}
                    width={64}
                    height={76}
                    unoptimized
                  />
                  <div>
                    <strong>{item.productName}</strong>
                    <p>Màu {item.colorName} / Size {item.size}</p>
                    <p className="checkout-mini-qty">Số lượng {item.quantity}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="order-summary checkout-summary-box">
              <h2>Tóm tắt đơn hàng</h2>
              <dl className="summary-rows">
                <div>
                  <dt>Tạm tính</dt>
                  <dd><Price value={quote.subtotal} /></dd>
                </div>
                <div>
                  <dt>{quote.coupon ? `Giảm giá · ${quote.coupon.code}` : "Giảm giá"}</dt>
                  <dd className={quote.discount > 0 ? "discount-val" : ""}>
                    {quote.discount > 0 ? `−${quote.discount.toLocaleString("vi-VN")} ₫` : "0 ₫"}
                  </dd>
                </div>
                <div>
                  <dt>Phí giao hàng</dt>
                  <dd><Price value={quote.shippingFee} /></dd>
                </div>
                <div className="summary-total">
                  <dt>Tổng phải trả</dt>
                  <dd><Price value={quote.grandTotal} /></dd>
                </div>
              </dl>

              <button type="submit" className="button summary-cta" disabled={submitting}>
                {submitting ? "Đang tạo đơn…" : "Xác nhận đặt hàng"}
                {!submitting && <Icon name="right" />}
              </button>
            </div>

            <p className="checkout-footnote">
              Kiểm tra người nhận, phương thức và tổng tiền trước khi xác nhận.
            </p>
          </aside>
        </form>
      )}
    </main>
  );
}
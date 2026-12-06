// src/components/cart-view.jsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Breadcrumbs, Icon, Price } from "./shop-ui";
import { friendlyError, privateApi } from "@/lib/private-client";
import { MAX_ITEM_QUANTITY, normalizeCouponCode } from "@/lib/pricing.mjs";

const COUPON_STORAGE_KEY = "clothy_pending_coupon";

export default function CartView({ emulator }) {
  const router = useRouter();
  const [authState, setAuthState] = useState("checking"); // checking | guest | ready
  const [cart, setCart] = useState(null);
  const [busySku, setBusySku] = useState(null);
  const [pageError, setPageError] = useState("");

  // State mã giảm giá
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null); // { code, discountAmount, message }
  const [couponStatus, setCouponStatus] = useState({ type: "", text: "" });
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  const initialCouponChecked = useRef(false);

  const evaluateSavedCoupon = useCallback(
    async (cartData, codeToCheck) => {
      const normalized = normalizeCouponCode(codeToCheck);
      if (!normalized || !cartData || cartData.items.length === 0 || cartData.hasIssues) {
        setAppliedCoupon(null);
        return;
      }
      setApplyingCoupon(true);
      try {
        const quote = await privateApi(emulator, "/api/checkout/quote", {
          method: "POST",
          body: { cartRevision: cartData.cartRevision, couponCode: normalized },
        });
        if (quote.coupon) {
          setAppliedCoupon(quote.coupon);
          setCouponInput(quote.coupon.code);
          setCouponStatus({ type: "success", text: quote.coupon.message });
          sessionStorage.setItem(COUPON_STORAGE_KEY, quote.coupon.code);
        }
      } catch (err) {
        setAppliedCoupon(null);
        setCouponStatus({ type: "error", text: friendlyError(err) });
      } finally {
        setApplyingCoupon(false);
      }
    },
    [emulator]
  );

  const loadCart = useCallback(
    async (keepCouponCode = null) => {
      setPageError("");
      try {
        const data = await privateApi(emulator, "/api/me/cart");
        setCart(data);
        const targetCode =
          keepCouponCode !== null
            ? keepCouponCode
            : sessionStorage.getItem(COUPON_STORAGE_KEY) || "";
        if (targetCode && data.items.length > 0 && !data.hasIssues) {
          await evaluateSavedCoupon(data, targetCode);
        } else {
          setAppliedCoupon(null);
          if (data.items.length === 0) {
            sessionStorage.removeItem(COUPON_STORAGE_KEY);
            setCouponInput("");
            setCouponStatus({ type: "", text: "" });
          }
        }
      } catch (err) {
        if (err.code === "AUTH_REQUIRED") {
          setAuthState("guest");
          return;
        }
        setPageError(friendlyError(err));
      }
    },
    [emulator, evaluateSavedCoupon]
  );

  useEffect(() => {
    let mounted = true;
    let unsubscribe;
    async function init() {
      const { storefrontAuth, onAuthStateChanged } = await import("@/lib/firebase-client");
      const auth = await storefrontAuth(emulator);
      if (!mounted) return;
      unsubscribe = onAuthStateChanged(auth, (user) => {
        if (!mounted) return;
        if (!user) {
          setAuthState("guest");
          setCart(null);
        } else {
          setAuthState("ready");
          const saved = !initialCouponChecked.current
            ? sessionStorage.getItem(COUPON_STORAGE_KEY) || ""
            : null;
          initialCouponChecked.current = true;
          loadCart(saved);
        }
      });
    }
    init().catch(() => setAuthState("guest"));
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [emulator, loadCart]);

  async function handleQuantityChange(item, nextQty) {
    if (busySku || !cart) return;
    if (nextQty < 1 || nextQty > MAX_ITEM_QUANTITY) return;
    setBusySku(item.variantId);
    setPageError("");
    try {
      const updated = await privateApi(
        emulator,
        `/api/me/cart/${encodeURIComponent(item.variantId)}`,
        {
          method: "PUT",
          body: { quantity: nextQty, cartRevision: cart.cartRevision },
        }
      );
      setCart(updated);
      const currentCode = appliedCoupon?.code || normalizeCouponCode(couponInput);
      if (currentCode && !updated.hasIssues) {
        await evaluateSavedCoupon(updated, currentCode);
      } else {
        setAppliedCoupon(null);
      }
    } catch (err) {
      setPageError(friendlyError(err));
      if (err.code === "CART_CHANGED" || err.code === "STOCK_CHANGED") {
        await loadCart(appliedCoupon?.code || "");
      }
    } finally {
      setBusySku(null);
    }
  }

  async function handleRemove(item) {
    if (busySku || !cart) return;
    setBusySku(item.variantId);
    setPageError("");
    try {
      const updated = await privateApi(
        emulator,
        `/api/me/cart/${encodeURIComponent(item.variantId)}`,
        {
          method: "DELETE",
          body: { cartRevision: cart.cartRevision },
        }
      );
      setCart(updated);
      if (updated.items.length === 0) {
        setAppliedCoupon(null);
        setCouponInput("");
        setCouponStatus({ type: "", text: "" });
        sessionStorage.removeItem(COUPON_STORAGE_KEY);
      } else if (appliedCoupon?.code && !updated.hasIssues) {
        await evaluateSavedCoupon(updated, appliedCoupon.code);
      }
    } catch (err) {
      setPageError(friendlyError(err));
      if (err.code === "CART_CHANGED") {
        await loadCart(appliedCoupon?.code || "");
      }
    } finally {
      setBusySku(null);
    }
  }

  async function handleApplyCoupon(e) {
    e.preventDefault();
    if (!cart || applyingCoupon) return;
    const normalized = normalizeCouponCode(couponInput);
    if (!normalized) {
      setCouponStatus({ type: "error", text: "Vui lòng nhập mã giảm giá." });
      return;
    }
    setApplyingCoupon(true);
    setCouponStatus({ type: "", text: "" });
    try {
      const quote = await privateApi(emulator, "/api/checkout/quote", {
        method: "POST",
        body: { cartRevision: cart.cartRevision, couponCode: normalized },
      });
      setCouponInput(normalized);
      setAppliedCoupon(quote.coupon);
      setCouponStatus({ type: "success", text: quote.coupon.message });
      sessionStorage.setItem(COUPON_STORAGE_KEY, normalized);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponStatus({ type: "error", text: friendlyError(err) });
      if (err.code === "CART_CHANGED" || err.code === "CART_ISSUES") {
        await loadCart("");
      }
    } finally {
      setApplyingCoupon(false);
    }
  }

  function handleClearCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponStatus({ type: "", text: "" });
    sessionStorage.removeItem(COUPON_STORAGE_KEY);
  }

  function proceedToCheckout() {
    if (!cart || cart.items.length === 0 || cart.hasIssues) return;
    if (appliedCoupon?.code) {
      sessionStorage.setItem(COUPON_STORAGE_KEY, appliedCoupon.code);
    }
    router.push("/thanh-toan");
  }

  if (authState === "checking") {
    return (
      <main id="main" className="shell cart-page">
        <p className="loading-state">Đang tải giỏ hàng…</p>
      </main>
    );
  }

  if (authState === "guest") {
    return (
      <main id="main" className="shell cart-page">
        <Breadcrumbs items={[{ name: "Giỏ hàng" }]} />
        <h1>Giỏ hàng</h1>
        <div className="cart-empty">
          <Icon name="bag" />
          <h2>Vui lòng đăng nhập để xem giỏ hàng</h2>
          <p>Giỏ hàng được lưu theo tài khoản để đồng bộ trên mọi thiết bị của bạn.</p>
          <Link className="button" href="/tai-khoan/dang-nhap?returnTo=%2Fgio-hang">
            Đăng nhập
          </Link>
        </div>
      </main>
    );
  }

  const discount = appliedCoupon?.discountAmount || 0;
  const subtotal = cart?.subtotal || 0;
  const shippingFee = cart?.items?.length ? cart.shippingFee : 0;
  const grandTotal = Math.max(0, subtotal - discount + shippingFee);

  return (
    <main id="main" className="shell cart-page">
      <Breadcrumbs items={[{ name: "Giỏ hàng" }]} />
      <h1>Giỏ hàng</h1>

      {pageError && (
        <p className="form-alert" role="alert" style={{ marginBottom: 20 }}>
          {pageError}
        </p>
      )}

      {!cart ? (
        <p className="loading-state">Đang đồng bộ dữ liệu giỏ hàng…</p>
      ) : cart.items.length === 0 ? (
        <div className="cart-empty">
          <Icon name="bag" />
          <h2>Giỏ hàng đang trống</h2>
          <p>Chọn một sản phẩm để bắt đầu.</p>
          <Link className="button" href="/danh-muc">
            Khám phá sản phẩm
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-main">
            {cart.hasIssues && (
              <p className="form-alert" role="alert" style={{ marginBottom: 16 }}>
                Có sản phẩm trong giỏ cần điều chỉnh số lượng hoặc xóa trước khi đặt hàng.
              </p>
            )}

            <ul className="cart-list">
              {cart.items.map((item) => {
                const isBusy = busySku === item.variantId;
                const maxAllowed = Math.min(MAX_ITEM_QUANTITY, item.stock || MAX_ITEM_QUANTITY);
                return (
                  <li className="cart-item" key={item.variantId}>
                    <Link href={`/san-pham/${item.productId}`} className="cart-thumb">
                      <Image
                        src={`/images/${item.image.file}`}
                        alt={item.image.alt || item.productName}
                        width={96}
                        height={112}
                        unoptimized
                      />
                    </Link>

                    <div className="cart-item-body">
                      <div className="cart-item-top">
                        <div>
                          <Link href={`/san-pham/${item.productId}`} className="cart-item-title">
                            {item.productName}
                          </Link>
                          <p className="cart-item-meta">
                            Size {item.size} / {item.colorName}
                          </p>
                          <p className="cart-item-unit">
                            <Price value={item.unitPrice} /> / chiếc
                          </p>
                        </div>
                        <button
                          type="button"
                          className="row-button"
                          disabled={isBusy}
                          onClick={() => handleRemove(item)}
                        >
                          Xóa
                        </button>
                      </div>

                      {item.issues.map((issue) => (
                        <p className="cart-line-issue" role="alert" key={issue.code}>
                          {issue.message}
                        </p>
                      ))}

                      <div className="cart-item-bottom">
                        <div className="qty-stepper" role="group" aria-label={`Số lượng ${item.productName}`}>
                          <button
                            type="button"
                            aria-label="Giảm số lượng"
                            disabled={isBusy || item.quantity <= 1}
                            onClick={() => handleQuantityChange(item, item.quantity - 1)}
                          >
                            −
                          </button>
                          <span aria-live="polite">{item.quantity}</span>
                          <button
                            type="button"
                            aria-label="Tăng số lượng"
                            disabled={isBusy || !item.available || item.quantity >= maxAllowed}
                            onClick={() => handleQuantityChange(item, item.quantity + 1)}
                          >
                            +
                          </button>
                        </div>
                        <span className="cart-line-total">
                          <Price value={item.lineTotal} />
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <section className="coupon-box" aria-labelledby="coupon-heading">
              <h2 id="coupon-heading">Mã giảm giá</h2>
              <form className="coupon-form" onSubmit={handleApplyCoupon}>
                <label className="sr-only" htmlFor="coupon-code-input">
                  Nhập mã giảm giá
                </label>
                <input
                  id="coupon-code-input"
                  type="text"
                  maxLength={20}
                  placeholder="Nhập mã (VD: LOP10)"
                  value={couponInput}
                  disabled={applyingCoupon || Boolean(appliedCoupon)}
                  onChange={(e) => setCouponInput(e.target.value)}
                />
                {appliedCoupon ? (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleClearCoupon}
                  >
                    Bỏ mã
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="secondary-btn"
                    disabled={applyingCoupon || cart.hasIssues}
                  >
                    {applyingCoupon ? "Đang kiểm tra…" : "Áp dụng"}
                  </button>
                )}
              </form>

              {couponStatus.text ? (
                <p
                  className={
                    couponStatus.type === "success" ? "coupon-hint success" : "coupon-hint error"
                  }
                  role="status"
                >
                  {couponStatus.text}
                </p>
              ) : (
                subtotal > 0 &&
                subtotal < 300000 && (
                  <p className="coupon-hint">
                    Thêm {(300000 - subtotal).toLocaleString("vi-VN")} ₫ để đạt mức tối thiểu 300.000 ₫ của LOP10.
                  </p>
                )
              )}
            </section>

            <div className="cart-back">
              <Link className="text-link" href="/danh-muc">
                Tiếp tục mua sắm <Icon name="right" />
              </Link>
            </div>
          </div>

          <aside className="order-summary" aria-labelledby="summary-heading">
            <h2 id="summary-heading">Tóm tắt đơn hàng</h2>
            <dl className="summary-rows">
              <div>
                <dt>Tạm tính</dt>
                <dd><Price value={subtotal} /></dd>
              </div>
              <div>
                <dt>{appliedCoupon ? `Giảm giá · ${appliedCoupon.code}` : "Giảm giá"}</dt>
                <dd className={discount > 0 ? "discount-val" : ""}>
                  {discount > 0 ? `−${discount.toLocaleString("vi-VN")} ₫` : "0 ₫"}
                </dd>
              </div>
              <div>
                <dt>Phí giao hàng</dt>
                <dd><Price value={shippingFee} /></dd>
              </div>
              <div className="summary-total">
                <dt>Tổng phải trả</dt>
                <dd><Price value={grandTotal} /></dd>
              </div>
            </dl>

            <button
              type="button"
              className="button summary-cta"
              disabled={cart.hasIssues || Boolean(busySku)}
              onClick={proceedToCheckout}
            >
              Tiến hành thanh toán <Icon name="right" />
            </button>
          </aside>
        </div>
      )}
    </main>
  );
}
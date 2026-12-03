"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { privateApi, friendlyError } from "@/lib/private-client";
import styles from "./thanh-toan.module.css";

function formatVnd(value) {
  return `${new Intl.NumberFormat("vi-VN").format(value || 0)}đ`;
}

const phonePattern = /^0\d{9}$/;

export default function CheckoutViewer({ emulator }) {
  const [items, setItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [shipping, setShipping] = useState(25000);
  const [total, setTotal] = useState(0);

  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [couponError, setCouponError] = useState("");

  const [shipTo, setShipTo] = useState({
    recipientName: "",
    phone: "",
    address: "",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [paymentMethod, setPaymentMethod] = useState("COD");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [orderResult, setOrderResult] = useState(null);

  const checkoutKeyRef = useRef(null);

  const fetchQuote = useCallback(
    async (code) => {
      const data = await privateApi(emulator, "/api/checkout/quote", {
        method: "POST",
        body: code ? { discountCode: code } : {},
      });
      setSubtotal(data.subtotal ?? 0);
      setDiscount(data.discount ?? 0);
      setShipping(data.shipping ?? data.shippingFee ?? 25000);
      setTotal(data.total ?? data.grandTotal ?? 0);
      checkoutKeyRef.current = crypto.randomUUID();
    },
    [emulator]
  );

  useEffect(() => {
    let active = true;

    async function initCheckout() {
      try {
        const [meRes, cartData] = await Promise.all([
          privateApi(emulator, "/api/me").catch(() => null),
          privateApi(emulator, "/api/me/cart"),
        ]);

        if (!active) return;

        const profile = meRes?.profile || meRes;
        if (profile) {
          setShipTo((prev) => ({
            recipientName: prev.recipientName || profile.displayName || "",
            phone: prev.phone || profile.phone || "",
            address: prev.address || profile.address || "",
          }));
        }

        const cartItems = cartData.items ?? [];
        setItems(cartItems);

        if (cartItems.length > 0) {
          await fetchQuote("");
        }
      } catch (err) {
        if (active) setError(friendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    }

    initCheckout();
    return () => {
      active = false;
    };
  }, [emulator, fetchQuote]);

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    const normalized = couponInput.trim().toUpperCase();
    if (!normalized) return;

    setCouponError("");
    setError("");
    try {
      await fetchQuote(normalized);
      setAppliedCode(normalized);
    } catch (err) {
      setCouponError(friendlyError(err));
    }
  };

  const handleRemoveCoupon = async () => {
    setCouponError("");
    setAppliedCode("");
    setCouponInput("");
    try {
      await fetchQuote("");
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    if (items.length === 0) return;

    const nextErrors = {};
    if (shipTo.recipientName.trim().length < 2 || shipTo.recipientName.trim().length > 80) {
      nextErrors.recipientName = "Họ tên người nhận phải từ 2 đến 80 ký tự.";
    }
    if (!phonePattern.test(shipTo.phone.trim())) {
      nextErrors.phone = "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng số 0.";
    }
    if (shipTo.address.trim().length < 10 || shipTo.address.trim().length > 250) {
      nextErrors.address = "Địa chỉ nhận hàng phải từ 10 đến 250 ký tự.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setError("");

    try {
      if (!checkoutKeyRef.current) {
        checkoutKeyRef.current = crypto.randomUUID();
      }

      const payload = {
        requestId: checkoutKeyRef.current,
        paymentMethod,
        shipTo: {
          recipientName: shipTo.recipientName.trim(),
          phone: shipTo.phone.trim(),
          address: shipTo.address.trim(),
        },
      };

      if (appliedCode) {
        payload.discountCode = appliedCode;
      }

      const data = await privateApi(emulator, "/api/orders", {
        method: "POST",
        body: payload,
      });

      checkoutKeyRef.current = null;
      setOrderResult(data);
    } catch (err) {
      if (err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setError(friendlyError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <main className={styles.container}>Đang tải thông tin thanh toán...</main>;
  }

  if (orderResult) {
    const finalOrderId = orderResult.orderId || orderResult.id;
    const finalTotal = orderResult.grandTotal ?? orderResult.total ?? total;
    return (
      <main className={styles.container}>
        <div className={styles.centerBox}>
          <h1 className={styles.pageTitle}>Đặt hàng thành công</h1>
          <p>
            Mã đơn hàng: <strong>{finalOrderId}</strong>
          </p>
          <p>
            Trạng thái đơn: <strong>Chờ xác nhận</strong>
          </p>
          <p>
            Tổng thanh toán: <strong>{formatVnd(finalTotal)}</strong>
          </p>
          {paymentMethod === "BANK_SIM" && (
            <div className={styles.bankSimBox}>
              <p>Tham chiếu chuyển khoản mô phỏng:</p>
              <code className={styles.bankRefCode}>
                {orderResult.paymentRef || `DEMO-${finalOrderId}`}
              </code>
            </div>
          )}
          <Link href="/tai-khoan/don-hang" className={styles.primaryBtn}>
            Xem đơn hàng của tôi
          </Link>
          <Link href="/" className={styles.secondaryBtn}>
            Tiếp tục mua sắm
          </Link>
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className={styles.container}>
        <div className={styles.centerBox}>
          <p>Giỏ hàng của bạn đang trống.</p>
          <Link href="/danh-muc" className={styles.primaryBtn}>
            Quay lại mua sắm
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.container}>
      <h1 className={styles.pageTitle}>Thanh toán đơn hàng</h1>

      {error && (
        <div role="alert" className={styles.alertBanner}>
          {error}
        </div>
      )}

      <div className={styles.layoutGrid}>
        <div className={styles.leftColumn}>
          <section className={styles.card}>
            <h2 className={styles.sectionTitle}>Sản phẩm đặt mua ({items.length})</h2>
            <div className={styles.itemList}>
              {items.map((item) => {
                const unitPrice =
                  item.priceSeenVnd ?? item.variant?.priceVnd ?? item.product?.priceVnd ?? 0;
                const productName = item.product?.name || item.productName || "Sản phẩm";
                const size = item.variant?.size || item.size || "-";
                const color = item.variant?.colorName || item.variant?.color || item.color || "-";

                return (
                  <div key={item.variantId} className={styles.itemRow}>
                    <div>
                      <div className={styles.itemName}>{productName}</div>
                      <div className={styles.itemMeta}>
                        Size: {size} | Màu: {color} | SL: {item.quantity}
                      </div>
                    </div>
                    <div className={styles.itemPrice}>
                      {formatVnd(unitPrice * item.quantity)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <form id="order-checkout-form" onSubmit={handleSubmitOrder} className={styles.card} noValidate>
            <h2 className={styles.sectionTitle}>Thông tin người nhận</h2>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label htmlFor="recipientName" className={styles.fieldLabel}>
                  Họ và tên người nhận *
                </label>
                <input
                  id="recipientName"
                  type="text"
                  className={styles.textInput}
                  value={shipTo.recipientName}
                  onChange={(e) => setShipTo({ ...shipTo, recipientName: e.target.value })}
                />
                {fieldErrors.recipientName && (
                  <span className={styles.fieldError}>{fieldErrors.recipientName}</span>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="phone" className={styles.fieldLabel}>
                  Số điện thoại *
                </label>
                <input
                  id="phone"
                  type="tel"
                  placeholder="0901234567"
                  className={styles.textInput}
                  value={shipTo.phone}
                  onChange={(e) => setShipTo({ ...shipTo, phone: e.target.value })}
                />
                {fieldErrors.phone && <span className={styles.fieldError}>{fieldErrors.phone}</span>}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="address" className={styles.fieldLabel}>
                Địa chỉ nhận hàng *
              </label>
              <input
                id="address"
                type="text"
                placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố"
                className={styles.textInput}
                value={shipTo.address}
                onChange={(e) => setShipTo({ ...shipTo, address: e.target.value })}
              />
              {fieldErrors.address && <span className={styles.fieldError}>{fieldErrors.address}</span>}
            </div>

            <h2 className={styles.sectionTitle}>Phương thức thanh toán</h2>
            <fieldset className={styles.paymentGroup}>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="COD"
                  className={styles.radioInput}
                  checked={paymentMethod === "COD"}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                />
                Thanh toán khi nhận hàng (COD)
              </label>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="BANK_SIM"
                  className={styles.radioInput}
                  checked={paymentMethod === "BANK_SIM"}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                />
                Chuyển khoản mô phỏng
              </label>
            </fieldset>
          </form>
        </div>

        <aside className={`${styles.card} ${styles.stickySummary}`}>
          <h2 className={styles.sectionTitle}>Mã giảm giá</h2>
          <form onSubmit={handleApplyCoupon} className={styles.couponForm}>
            <input
              type="text"
              placeholder="Nhập mã (VD: LOP10)"
              className={styles.couponInput}
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
            />
            <button type="submit" className={styles.applyBtn} disabled={!couponInput.trim()}>
              Áp dụng
            </button>
          </form>
          {couponError && <p className={styles.fieldError}>{couponError}</p>}

          {appliedCode && (
            <div className={styles.appliedTag}>
              <span>
                Đã áp dụng: <strong>{appliedCode}</strong>
              </span>
              <button type="button" onClick={handleRemoveCoupon} className={styles.removeCouponBtn}>
                Bỏ mã
              </button>
            </div>
          )}

          <hr className={styles.divider} />

          <h2 className={styles.sectionTitle}>Tóm tắt thanh toán</h2>
          <div className={styles.summaryRow}>
            <span>Tạm tính</span>
            <span>{formatVnd(subtotal)}</span>
          </div>
          <div className={styles.summaryRow}>
            <span>Tiền giảm</span>
            <span className={styles.discountText}>-{formatVnd(discount)}</span>
          </div>
          <div className={styles.summaryRow}>
            <span>Phí giao hàng</span>
            <span>{formatVnd(shipping)}</span>
          </div>
          <hr className={styles.divider} />
          <div className={`${styles.summaryRow} ${styles.totalRow}`}>
            <span>Tổng phải trả</span>
            <span>{formatVnd(total)}</span>
          </div>

          <button
            type="submit"
            form="order-checkout-form"
            disabled={submitting}
            className={styles.primaryBtn}
          >
            {submitting ? "Đang xử lý đơn hàng..." : "Xác nhận đặt hàng"}
          </button>
        </aside>
      </div>
    </main>
  );
}
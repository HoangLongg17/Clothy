// src/components/customer-orders-view.jsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Breadcrumbs, Icon, Price } from "./shop-ui";
import { friendlyError, privateApi } from "@/lib/private-client";

const ORDER_STATUS_LABEL = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  SHIPPING: "Đang giao",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

const PAYMENT_STATUS_LABEL = {
  COD_DUE: "Chờ thu",
  COD_COLLECTED: "Đã thu COD",
  SIM_PENDING: "Chờ xác nhận mô phỏng",
  SIM_PAID: "Đã xác nhận mô phỏng",
  VOID: "Đã hủy",
};

const TIMELINE_STEPS = ["PENDING", "CONFIRMED", "SHIPPING", "COMPLETED"];

const vnTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "medium",
});

function formatVnTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : vnTimeFormatter.format(d);
}

export default function CustomerOrdersView({ emulator, orderId, justCreated }) {
  const [authState, setAuthState] = useState("checking");
  const [orders, setOrders] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancelActionRef = useRef(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      if (orderId) {
        const data = await privateApi(emulator, `/api/orders/${encodeURIComponent(orderId)}`);
        setDetail(data);
      } else {
        const data = await privateApi(emulator, "/api/orders");
        setOrders(data.items || []);
      }
    } catch (err) {
      if (err.code === "AUTH_REQUIRED") {
        setAuthState("guest");
        return;
      }
      setErrorMsg(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [emulator, orderId]);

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
          setLoading(false);
        } else {
          setAuthState("ready");
          loadData();
        }
      });
    }
    init().catch(() => {
      setAuthState("guest");
      setLoading(false);
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [emulator, loadData]);

  async function handleConfirmCancel() {
    if (!detail || cancelling) return;
    setCancelling(true);
    setErrorMsg("");
    if (cancelActionRef.current?.orderId !== detail.id) {
      cancelActionRef.current = { orderId: detail.id, actionId: globalThis.crypto.randomUUID() };
    }
    const actionId = cancelActionRef.current.actionId;
    try {
      const updated = await privateApi(
        emulator,
        `/api/orders/${encodeURIComponent(detail.id)}/cancel`,
        { method: "POST", body: { actionId, expectedStatus: detail.orderStatus } }
      );
      cancelActionRef.current = null;
      setDetail(updated);
      setConfirmCancelOpen(false);
    } catch (err) {
      setErrorMsg(friendlyError(err));
      setConfirmCancelOpen(false);
      await loadData();
    } finally {
      setCancelling(false);
    }
  }

  if (authState === "checking" || (authState === "ready" && loading)) {
    return (
      <main id="main" className="shell orders-wrap">
        <p className="loading-state">Đang tải thông tin đơn hàng…</p>
      </main>
    );
  }

  if (authState === "guest") {
    const target = orderId ? `/tai-khoan/don-hang/${encodeURIComponent(orderId)}` : "/tai-khoan/don-hang";
    return (
      <main id="main" className="shell orders-wrap">
        <Breadcrumbs items={[{ name: "Tài khoản", href: "/tai-khoan" }, { name: "Đơn mua" }]} />
        <h1>Đơn mua của tôi</h1>
        <div className="cart-empty">
          <h2>Vui lòng đăng nhập để xem đơn hàng</h2>
          <p>Lịch sử và trạng thái giao hàng thuộc quyền riêng tư của tài khoản.</p>
          <Link className="button" href={`/tai-khoan/dang-nhap?returnTo=${encodeURIComponent(target)}`}>
            Đăng nhập
          </Link>
        </div>
      </main>
    );
  }

  if (orderId) {
    if (errorMsg && !detail) {
      return (
        <main id="main" className="shell orders-wrap">
          <Breadcrumbs
            items={[
              { name: "Tài khoản", href: "/tai-khoan" },
              { name: "Đơn mua", href: "/tai-khoan/don-hang" },
              { name: orderId },
            ]}
          />
          <p className="form-alert" role="alert">{errorMsg}</p>
          <div style={{ marginTop: 18 }}>
            <Link className="text-link" href="/tai-khoan/don-hang">
              Về danh sách đơn mua <Icon name="right" />
            </Link>
          </div>
        </main>
      );
    }

    if (!detail) return null;

    // Màn hình Xác nhận hủy đơn riêng biệt (giống Figma 08 · Xác nhận hủy đơn)
    if (confirmCancelOpen && detail.canCancel) {
      const itemsSummary = (detail.items || [])
        .map((item) => {
          const itemName = item.productName || item.name || "Sản phẩm";
          return `${itemName} · ${item.size} / ${item.colorName} · ${item.quantity} chiếc`;
        })
        .join(", ");

      return (
        <main id="main" className="shell orders-wrap">
          <Breadcrumbs
            items={[
              { name: "Tài khoản", href: "/tai-khoan" },
              { name: "Đơn mua", href: "/tai-khoan/don-hang" },
            ]}
          />

          <h1 style={{ marginTop: 18 }}>Xác nhận hủy đơn</h1>
          <p className="cancel-question">Bạn muốn hủy đơn #{detail.orderCode}?</p>
          {itemsSummary && <p className="cancel-items-summary">{itemsSummary}</p>}

          {errorMsg && (
            <p className="form-alert" role="alert" style={{ marginTop: 18, maxWidth: 420 }}>
              {errorMsg}
            </p>
          )}

          <div className="cancel-stack-actions">
            <button
              type="button"
              className="btn-outline-card"
              disabled={cancelling}
              onClick={() => setConfirmCancelOpen(false)}
            >
              Giữ đơn hàng
            </button>
            <button
              type="button"
              className="button btn-cancel-submit"
              disabled={cancelling}
              onClick={handleConfirmCancel}
            >
              {cancelling ? "Đang hủy…" : "Xác nhận hủy"}
            </button>
          </div>
        </main>
      );
    }

    const methodLabel =
      detail.paymentMethod === "COD" ? "Thanh toán khi nhận hàng" : "Chuyển khoản mô phỏng";
    const isCancelled = detail.orderStatus === "CANCELLED";
    const currentStepIdx = TIMELINE_STEPS.indexOf(detail.orderStatus);

    return (
      <main id="main" className="shell orders-wrap">
        <Breadcrumbs
          items={[
            { name: "Tài khoản", href: "/tai-khoan" },
            { name: "Đơn mua", href: "/tai-khoan/don-hang" },
          ]}
        />

        <p className="eyebrow" style={{ marginTop: 18 }}>
          {justCreated && !isCancelled ? "ĐẶT HÀNG THÀNH CÔNG" : "ĐƠN MUA CỦA TÔI"}
        </p>

        <h1 style={{ marginTop: 8 }}>
          {justCreated && !isCancelled ? "Đã nhận đơn hàng" : "Chi tiết đơn hàng"}
        </h1>
        <p className="muted">
          #{detail.orderCode} / {methodLabel}
        </p>

        {errorMsg && (
          <p className="form-alert" role="alert" style={{ marginTop: 16 }}>
            {errorMsg}
          </p>
        )}

        <div className="order-detail-grid">
          <div className="order-detail-left">
            <section className="payment-summary-card" aria-label="Thông tin thanh toán">
              <h2>Thanh toán</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                {detail.paymentMethod === "COD" ? "Số tiền thu khi giao" : "Số tiền mô phỏng"}
              </p>
              <p className="order-big-amount">
                <Price value={detail.grandTotal} />
              </p>
              <span className="state-badge">
                {PAYMENT_STATUS_LABEL[detail.paymentStatus] || detail.paymentStatus}
              </span>
              {detail.paymentRef && (
                <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>
                  Mã tham chiếu {detail.paymentRef}
                </p>
              )}
              <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
                Phí giao hàng đã tính trong tổng tiền.
              </p>
            </section>

            <div className="order-detail-actions-col">
              {detail.canCancel && (
                <button
                  type="button"
                  className="btn-outline-card"
                  onClick={() => setConfirmCancelOpen(true)}
                >
                  Hủy đơn hàng
                </button>
              )}
              <Link className="text-link" href="/tai-khoan/don-hang">
                Về danh sách đơn mua <Icon name="right" />
              </Link>
            </div>
          </div>

          <section aria-label="Tiến trình đơn hàng">
            <h2>Tiến trình đơn hàng</h2>
            <ol className="order-timeline">
              {isCancelled ? (
                <>
                  <li className="step done">
                    <span className="dot" />
                    <span>Chờ xác nhận</span>
                  </li>
                  <li className="step done active cancelled">
                    <span className="dot" />
                    <strong>Đã hủy</strong>
                  </li>
                </>
              ) : (
                TIMELINE_STEPS.map((step, idx) => {
                  const isDone = idx <= currentStepIdx && currentStepIdx !== -1;
                  const isCurrent = step === detail.orderStatus;
                  return (
                    <li
                      key={step}
                      className={`step ${isDone ? "done" : ""} ${isCurrent ? "active" : ""}`}
                    >
                      <span className="dot" />
                      <span>
                        {isCurrent ? <strong>{ORDER_STATUS_LABEL[step]}</strong> : ORDER_STATUS_LABEL[step]}
                      </span>
                    </li>
                  );
                })
              )}
            </ol>
          </section>
        </div>

        <section className="order-snapshot-box" aria-label="Thông tin giao hàng và sản phẩm">
          <h2>Bản chụp đơn hàng</h2>
          <p className="muted" style={{ fontSize: 14 }}>
            Người nhận: <strong>{detail.shipTo.recipientName}</strong> · {detail.shipTo.phone} ·{" "}
            {detail.shipTo.address}
          </p>
          <ul className="snapshot-items">
            {detail.items.map((item) => (
              <li key={item.variantId}>
                <span>
                  {item.productName || item.name || "Sản phẩm"} · Size {item.size} / {item.colorName} × {item.quantity}
                  <small className="muted" style={{ display: "block", marginTop: 4 }}>
                    Đơn giá lúc mua: <Price value={item.unitPrice} />
                  </small>
                </span>
                <strong>
                  <Price value={item.lineTotal} />
                </strong>
              </li>
            ))}
          </ul>
          <div className="snapshot-money">
            <span>Tạm tính: <Price value={detail.subtotal} /></span>
            {detail.discount > 0 && (
              <span>
                Giảm giá{detail.couponSnapshot?.code ? ` (${detail.couponSnapshot.code})` : ""}: −
                {detail.discount.toLocaleString("vi-VN")} ₫
              </span>
            )}
            <span>Phí giao: <Price value={detail.shippingFee} /></span>
          </div>

          {Array.isArray(detail.events) && detail.events.length > 0 && (
            <div className="order-events-log">
              <h3>Lịch sử thay đổi</h3>
              <ul>
                {detail.events.map((ev) => (
                  <li key={ev.id}>
                    <span>{formatVnTime(ev.createdAt)}</span>
                    <span>
                      {ev.toOrderStatus ? ORDER_STATUS_LABEL[ev.toOrderStatus] || ev.toOrderStatus : ev.action}
                      {ev.toPaymentStatus
                        ? ` · ${PAYMENT_STATUS_LABEL[ev.toPaymentStatus] || ev.toPaymentStatus}`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="shell orders-wrap">
      <Breadcrumbs items={[{ name: "Tài khoản", href: "/tai-khoan" }, { name: "Đơn mua" }]} />
      <h1>Đơn mua của tôi</h1>

      {errorMsg && (
        <p className="form-alert" role="alert" style={{ marginBottom: 18 }}>
          {errorMsg}
        </p>
      )}

      {orders.length === 0 ? (
        <div className="cart-empty">
          <h2>Bạn chưa có đơn hàng nào</h2>
          <p>Khám phá các mẫu áo và quần thường nhật để đặt đơn đầu tiên.</p>
          <Link className="button" href="/danh-muc">
            Khám phá sản phẩm
          </Link>
        </div>
      ) : (
        <ul className="order-cards">
          {orders.map((ord) => (
            <li className="order-card-row" key={ord.id}>
              <div>
                <strong>#{ord.orderCode}</strong>
                <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>
                  {ord.paymentMethod === "COD" ? "COD" : "Chuyển khoản mô phỏng"} ·{" "}
                  <Price value={ord.grandTotal} />
                </p>
                <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  Đặt lúc {formatVnTime(ord.createdAt)}
                </p>
                <span className="state-badge" style={{ marginTop: 10 }}>
                  {ORDER_STATUS_LABEL[ord.orderStatus] || ord.orderStatus}
                </span>
              </div>
              <Link className="text-link" href={`/tai-khoan/don-hang/${encodeURIComponent(ord.id)}`}>
                Chi tiết <Icon name="right" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
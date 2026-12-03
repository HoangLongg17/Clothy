"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/account/session";
import { Icon, Price } from "@/components/shop-ui";
import {
  getCartItemsAction,
  updateCartItemQuantityAction,
  removeCartItemAction,
} from "./actions";
import styles from "./gio-hang.module.css";

function formatVnd(value) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value ?? 0);
}

export default function CartViewer() {
  const { profile } = useSession();
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [quantities, setQuantities] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState({ message: "", ok: false });

  const loadCart = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getCartItemsAction(profile.uid);
      const list = (data.items ?? []).filter((i) => i.product);
      setItems(list);
      setQuantities(
        Object.fromEntries(list.map((i) => [i.variantId, i.quantity || 1]))
      );
    } catch (err) {
      setError(err.message || "Không tải được giỏ hàng. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!profile) {
      const here = location.pathname + location.search;
      location.replace(
        "/tai-khoan/dang-nhap?returnTo=" + encodeURIComponent(here)
      );
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadCart();
  }, [profile, loadCart]);

  const linePrice = (item) => (item.priceSeenVnd || item.product.priceVnd || 0) * (quantities[item.variantId] || 1);
  const subtotal = items.reduce((sum, it) => sum + linePrice(it), 0);

  function changeQty(variantId, nextQty) {
    if (!profile) return;
    if (!Number.isSafeInteger(nextQty) || nextQty < 0 || nextQty > 10) return;
    setFeedback({ message: "", ok: false });
    const optimistic = { ...quantities, [variantId]: nextQty };
    setQuantities(optimistic);
    updateCartItemQuantityAction(profile.uid, variantId, nextQty)
      .then((result) => {
        if (!result.ok) {
          setFeedback({ message: result.message || "Không cập nhật được số lượng.", ok: false });
          loadCart();
          return;
        }
        if (result.removed) {
          setItems(items.filter((i) => i.variantId !== variantId));
          const next = { ...quantities };
          delete next[variantId];
          setQuantities(next);
        }
        setFeedback({ message: "Đã cập nhật giỏ hàng.", ok: true });
        setTimeout(() => setFeedback({ message: "", ok: false }), 2500);
      })
      .catch(() => {
        setFeedback({ message: "Lỗi kết nối. Vui lòng thử lại.", ok: false });
        loadCart();
      });
  }

  function removeItem(variantId) {
    if (!profile) return;
    setFeedback({ message: "", ok: false });
    removeCartItemAction(profile.uid, variantId)
      .then((result) => {
        if (!result.ok) {
          setFeedback({ message: result.message || "Không xóa được sản phẩm.", ok: false });
          loadCart();
          return;
        }
        setItems(items.filter((i) => i.variantId !== variantId));
        const next = { ...quantities };
        delete next[variantId];
        setQuantities(next);
        setFeedback({ message: "Đã xóa sản phẩm khỏi giỏ hàng.", ok: true });
        setTimeout(() => setFeedback({ message: "", ok: false }), 2500);
      })
      .catch(() => {
        setFeedback({ message: "Lỗi kết nối. Vui lòng thử lại.", ok: false });
        loadCart();
      });
  }

  if (loading) {
    return (
      <main id="content" className={styles.root}>
        <div className="shell">
          <div className="loading-state">Đang tải giỏ hàng…</div>
        </div>
      </main>
    );
  }

  return (
    <main id="content" className={styles.root}>
      <div className="shell">
        <nav className="crumbs" aria-label="Đường dẫn">
          <Link href="/">Trang chủ</Link>
          <span className="slash" aria-hidden="true">/</span>
          <span aria-current="page">Giỏ hàng</span>
        </nav>

        <h1 className={styles.title}>Giỏ hàng</h1>
        <p className={styles.subtitle}>
          Sản phẩm bạn đã chọn. Hãy kiểm tra số lượng trước khi đặt hàng.
        </p>

        {error && <div className="feedback">{error}</div>}
        {feedback.message && (
          <div className={`feedback ${feedback.ok ? "ok" : ""}`}>
            {feedback.message}
          </div>
        )}

        {items.length === 0 ? (
          <div className={styles.empty}>
            <Icon name="bag" />
            <h2 className={styles.emptyTitle}>Giỏ hàng đang trống</h2>
            <p className={styles.emptyText}>
              Bạn chưa có sản phẩm nào trong giỏ. Hãy chọn sản phẩm để bắt đầu mua sắm.
            </p>
            <Link href="/danh-muc" className="button">
              Mua sắm ngay
            </Link>
          </div>
        ) : (
          <div className={styles.grid}>
            <div className={styles.items}>
              {items.map((item) => {
                const qty = quantities[item.variantId] || 1;
                const product = item.product;
                const image = product?.image;
                const photoSrc = image?.file ? `/images/${image.file}` : undefined;
                const photoAlt = image?.alt || product?.name || "Sản phẩm";
                return (
                  <div key={item.id} className={styles.item}>
                    {photoSrc ? (
                      <Image
                        src={photoSrc}
                        alt={photoAlt}
                        width={104}
                        height={104}
                        className={styles.itemImage}
                        loading="lazy"
                        unoptimized
                      />
                    ) : (
                      <span className={styles.itemImagePlaceholder}>
                        <Icon name="bag" /> Ảnh
                      </span>
                    )}
                    <div className={styles.info}>
                      <div className={styles.name}>
                        {product?.name || "Sản phẩm"}
                      </div>
                      {item.variant && (
                        <div className={styles.variant}>
                          {item.variant.size} /
                          {item.variant.colorName || item.variant.colorCode || ""}
                        </div>
                      )}
                    </div>
                    <div className={styles.price}>
                      <Price value={item.priceSeenVnd || product.priceVnd || 0} />
                    </div>
                    <div className={styles.qty}>
                      <button
                        className={styles.qtyBtn}
                        aria-label="Giảm số lượng"
                        onClick={() => changeQty(item.variantId, qty - 1)}
                        disabled={qty <= 1}
                      >
                        −
                      </button>
                      <span className={styles.qtyValue}>{qty}</span>
                      <button
                        className={styles.qtyBtn}
                        aria-label="Tăng số lượng"
                        onClick={() => changeQty(item.variantId, qty + 1)}
                        disabled={qty >= 10}
                      >
                        +
                      </button>
                    </div>
                    <div className={styles.total}>
                      <Price value={linePrice(item)} />
                    </div>
                    <div className={styles.remove}>
                      <button
                        className={styles.removeBtn}
                        onClick={() => removeItem(item.variantId)}
                        aria-label="Xóa sản phẩm"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={styles.summary}>
              <h2 className={styles.summaryTitle}>Tổng đơn hàng</h2>
              <div className={styles.summaryRow}>
                <span className={styles.label}>Tạm tính</span>
                <span>{formatVnd(subtotal)}</span>
              </div>
              <div className={styles.summaryRow}>
                <span className={styles.label}>Phí giao hàng</span>
                <span>{formatVnd(25000)}</span>
              </div>
              <div className={`${styles.summaryRow} ${styles.total}`}>
                <span className={styles.label}>Tổng thanh toán</span>
                <span>{formatVnd(subtotal + 25000)}</span>
              </div>
              <button
                className="button checkout"
                onClick={() => router.push("/thanh-toan")}
              >
                Xác nhận đặt hàng
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
// src/app/(shop)/gio-hang/page.jsx
import CartView from "@/components/cart-view";

export const metadata = {
  title: "Giỏ hàng",
  description: "Xem lại sản phẩm đã chọn, áp dụng mã giảm giá và chuẩn bị thanh toán tại CLOTHY.",
};

export default function CartPage() {
  const emulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  return <CartView emulator={emulator} />;
}
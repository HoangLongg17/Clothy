// src/app/(shop)/thanh-toan/page.jsx
import CheckoutView from "@/components/checkout-view";

export const metadata = {
  title: "Thanh toán",
  description: "Xác nhận thông tin giao nhận, phương thức thanh toán và đặt hàng tại CLOTHY.",
};

export default function CheckoutPage() {
  const emulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  return <CheckoutView emulator={emulator} />;
}
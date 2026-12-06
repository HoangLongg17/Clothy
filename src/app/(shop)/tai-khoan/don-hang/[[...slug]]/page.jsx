// src/app/(shop)/tai-khoan/don-hang/[[...slug]]/page.jsx
import CustomerOrdersView from "@/components/customer-orders-view";

export const metadata = {
  title: "Đơn mua của tôi",
};

export default async function CustomerOrdersPage({ params, searchParams }) {
  const { slug = [] } = await params;
  const sp = await searchParams;
  const orderId = slug[0] ? decodeURIComponent(slug[0]) : null;
  const justCreated = sp?.created === "1";
  const emulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  return <CustomerOrdersView emulator={emulator} orderId={orderId} justCreated={justCreated} />;
}
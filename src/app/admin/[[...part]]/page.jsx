import { notFound } from "next/navigation";
import { connection } from "next/server";
import { webAuthEmulator } from "@/lib/server/auth-emulator";
import PrivateGate from "@/components/account/session";
import { AdminShell } from "@/components/admin/admin-shell";
import { Products } from "@/components/admin/products";
import { References } from "@/components/admin/references";
import { SizeCharts } from "@/components/admin/size-charts";
import { Customers } from "@/components/admin/customers";
import { Orders } from "@/components/admin/orders";
import { InventoryAdjustment } from "@/components/admin/inventory-adjustment";
import CouponsManager from "@/components/admin/coupons-manager";
import "@/app/accounts-admin.css";

export const metadata = { title: "Quản trị cửa hàng", robots: { index: false, follow: false } };
export default async function AdminPage({ params, searchParams }) {
  await connection();
  const { part = [] } = await params;
  const query = await searchParams;
  const [section = "san-pham", id, action, variantId] = part;
  const adjustingInventory = section === "san-pham" && action === "dieu-chinh-ton-kho" && !!variantId && part.length === 4;
  const creating = !id && query.tao === "1";
  if (part.length > 2 && !adjustingInventory) notFound();
  const emulator = webAuthEmulator();
  let view;
  switch (section) {
    case "san-pham": view = adjustingInventory
      ? <InventoryAdjustment key={variantId} productId={id} variantId={variantId}/>
      : <Products id={id} creating={creating} startingTab={query.tab}/>; break;
    case "bang-kich-co": view = <SizeCharts id={id} creating={creating}/>; break;
    case "thuong-hieu":
    case "danh-muc": view = <References type={section === "danh-muc" ? "categories" : "brands"} id={id} creating={creating}/>; break;
    case "khach-hang": view = <Customers key={id || "list"} uid={id}/>; break;
    case "don-hang": view = <Orders key={id || "list"} id={id}/>; break;
    case "ma-giam-gia": view = <CouponsManager emulator={emulator}/>; break;
    default: notFound();
  }
  return <PrivateGate emulator={emulator} admin><AdminShell>{view}</AdminShell></PrivateGate>;
}
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { webAuthEmulator } from "@/lib/server/auth-emulator";
import PrivateGate from "@/components/account/session";
import { AdminShell } from "@/components/admin/admin-shell";
import { Products } from "@/components/admin/products";
import { References } from "@/components/admin/references";
import { SizeCharts } from "@/components/admin/size-charts";
import { Customers } from "@/components/admin/customers";
import CouponsManager from "@/components/admin/coupons-manager";
import "@/app/accounts-admin.css";

export const metadata = { title: "Quản trị cửa hàng", robots: { index: false, follow: false } };
export default async function AdminPage({ params, searchParams }) {
  await connection();
  const { part = [] } = await params;
  const [section = "san-pham", id] = part;
  const creating = !id && (await searchParams).tao === "1";
  if (part.length > 2) notFound();
  const emulator = webAuthEmulator();
  let view;
  switch (section) {
    case "san-pham": view = <Products id={id} creating={creating}/>; break;
    case "bang-kich-co": view = <SizeCharts id={id} creating={creating}/>; break;
    case "thuong-hieu":
    case "danh-muc": view = <References type={section === "danh-muc" ? "categories" : "brands"} id={id} creating={creating}/>; break;
    case "khach-hang": view = <Customers key={id || "list"} uid={id}/>; break;
    case "ma-giam-gia": view = <CouponsManager emulator={emulator}/>; break;
    default: notFound();
  }
  return <PrivateGate emulator={emulator} admin><AdminShell>{view}</AdminShell></PrivateGate>;
}
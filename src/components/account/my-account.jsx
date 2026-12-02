"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, Price } from "@/components/shop-ui";
import { useSession } from "./session";
import { Field, Feedback } from "./form-ui";
import { DataView, dateText, useSave } from "./data-view";
import { orderNames, paymentNames } from "@/lib/merchandise-fields.mjs";
import { profileChanges } from "@/lib/account-fields.mjs";

export function AccountHome() {
  const { profile, logout } = useSession();
  return <><h1>Tài khoản của tôi</h1><h2 className="owner-name">{profile.displayName}</h2><p>{profile.email}</p>
    <nav className="account-links" aria-label="Tài khoản">
      <Link href="/tai-khoan/ho-so"><Icon name="user"/>Hồ sơ cá nhân<Icon name="right"/></Link>
      <Link href="/tai-khoan/don-hang"><Icon name="bag"/>Đơn mua của tôi<Icon name="right"/></Link>
      {profile.isAdmin && <Link href="/admin"><Icon name="menu"/>Quản trị cửa hàng<Icon name="right"/></Link>}
      <button onClick={logout}>Đăng xuất<Icon name="right"/></button>
    </nav></>;
}
export function ProfileEditor() {
  const { profile, setProfile, api } = useSession();
  const { save, busy, error, notice } = useSave();
  function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    save(async () => { setProfile(await api("/api/me", { method: "PATCH", body: profileChanges(data) })); });
  }
  return <><h1>Hồ sơ cá nhân</h1><form onSubmit={submit} className="stack-form" noValidate>
    <Field name="displayName" label="Họ và tên" maxLength={80} required defaultValue={profile.displayName} autoComplete="name" error={error}/>
    <Field name="email" label="Email đăng nhập" value={profile.email} disabled readOnly />
    <Field name="phone" label="Số điện thoại" defaultValue={profile.phone} type="tel" autoComplete="tel" error={error}/>
    <Field name="address" label="Địa chỉ giao mặc định" defaultValue={profile.address} autoComplete="street-address" maxLength={250} multiline error={error}
      hint="Số nhà, đường, phường hoặc xã, tỉnh hoặc thành phố."/>
    <Feedback error={error?.field ? null : error} message={notice}/><button className="button" disabled={busy}>Lưu thay đổi</button>
  </form><Link href="/tai-khoan" className="text-link">Quay lại tài khoản <Icon name="right"/></Link></>;
}

export function OrderRows({ orders, own = false }) {
  return orders.length ? <div className="table-scroll" role="region" tabIndex={0} aria-label="Danh sách đơn hàng"><table className="admin-table">
    <thead><tr><th>Mã đơn</th><th>Ngày đặt</th><th>Trạng thái</th><th>Tổng tiền</th></tr></thead>
    <tbody>{orders.map((o) => <tr key={o.id}><th scope="row">{own ? <Link href={"/tai-khoan/don-hang/" + encodeURIComponent(o.id)}>{o.id}</Link> : o.id}</th>
      <td>{dateText(o.createdAt)}</td><td>{orderNames[o.orderStatus] || o.orderStatus}</td><td><Price value={o.grandTotal}/></td></tr>)}</tbody>
  </table></div> : <p className="empty-note">Chưa có đơn hàng.</p>;
}
export function Orders({ id }) {
  const [cursor, setCursor] = useState("");
  const path = "/api/orders" + (id ? "/" + encodeURIComponent(id) : "?cursor=" + encodeURIComponent(cursor));
  return <section className="orders-wrap shell"><Link className="text-link" href="/tai-khoan">Tài khoản của tôi</Link><h1>{id ? "Chi tiết đơn hàng" : "Đơn mua của tôi"}</h1>
    <DataView paths={[path]}>{([data]) => id ? <div className="detail-panel">
      <h2>{data.id}</h2><p>{dateText(data.createdAt)} · {orderNames[data.orderStatus]} · {paymentNames[data.paymentStatus]}</p>
      <p>{data.shipTo.name} · {data.shipTo.phone}</p><p>{data.shipTo.address}</p>
      <ul>{data.items.map((line, n) => <li key={n}>{line.name} · {line.size} / {line.colorName} × {line.quantity} · <Price value={line.unitPrice}/></li>)}</ul>
      <p><strong>Tổng thanh toán </strong><Price value={data.grandTotal}/></p><Link className="text-link" href="/tai-khoan/don-hang">Quay lại danh sách</Link>
    </div> : <><OrderRows orders={data.items} own/><div className="action-links">{cursor && <button onClick={() => setCursor("")}>Về trang đầu</button>}
      {data.nextCursor && <button onClick={() => setCursor(data.nextCursor)}>Trang tiếp</button>}</div></>}</DataView></section>;
}

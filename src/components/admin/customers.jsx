"use client";

import Link from "next/link";
import { useState } from "react";
import { DataView, dateText, useSave } from "../account/data-view";
import { Field } from "../account/form-ui";
import { OrderRows } from "../account/my-account";
import { useSession } from "../account/session";
import { Badge, Heading, SaveFooter, Table } from "./admin-shell";

function Pager({ cursor, next, go }) {
  return <div className="action-links">{cursor && <button onClick={() => go("")}>Về trang đầu</button>}{next && <button onClick={() => go(next)}>Trang tiếp</button>}</div>;
}
export function Customers({ uid }) {
  const [prefix, setPrefix] = useState("");
  const [cursor, setCursor] = useState("");
  if (uid) return <DataView paths={["/api/admin/customers/" + encodeURIComponent(uid) + "?cursor=" + encodeURIComponent(cursor)]}>
    {([data], reload) => <CustomerDetails data={data} reload={reload} pager={<Pager cursor={cursor} next={data.orders.nextCursor} go={setCursor}/>}/>}</DataView>;
  return <><Heading title="Khách hàng" description="Mở hồ sơ để kiểm tra trạng thái tài khoản và các đơn mua."/>
    <form className="search-line" onSubmit={(e) => { e.preventDefault(); setPrefix(new FormData(e.currentTarget).get("email").trim()); setCursor(""); }}>
      <Field name="email" label="Tìm khách theo tiền tố email" type="search" placeholder="Nhập phần đầu của email" maxLength={254}/>
      <button className="button">Tìm khách hàng</button>
    </form><DataView paths={["/api/admin/customers?" + new URLSearchParams({ email: prefix, cursor })]}>{([data]) => <>
      {data.items.length ? <Table label="Danh sách khách hàng" heads={["Họ và tên","Email","Vai trò","Trạng thái"]}>
        {data.items.map((row) => <tr key={row.uid}><th scope="row"><Link href={"/admin/khach-hang/" + encodeURIComponent(row.uid)}>{row.displayName || row.email}</Link></th><td>{row.email}</td><td>Khách hàng</td>
          <td><Badge active={row.status === "ACTIVE"}>{row.status === "ACTIVE" ? "Hoạt động" : "Bị khóa"}</Badge></td></tr>)}</Table>
      : <p className="empty-note">Không tìm thấy khách hàng{prefix ? " có email bắt đầu bằng “" + prefix + "”" : ""}.</p>}
      <Pager cursor={cursor} next={data.nextCursor} go={setCursor}/></>}</DataView></>;
}
function CustomerDetails({ data, reload, pager }) {
  const { api } = useSession(); const state = useSave();
  const { profile: p, orders } = data, active = p.status === "ACTIVE";
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const reason = new FormData(form).get("reason");
    state.save(async () => { await api("/api/admin/customers/" + encodeURIComponent(p.uid), { method: "PATCH",
      body: { reason, status: active ? "LOCKED" : "ACTIVE", expectedRevision: p.revision } }); form.reset(); reload(); }, active ? "Đã khóa tài khoản." : "Đã mở lại tài khoản.");
  }
  return <><Heading title="Hồ sơ khách hàng"/><form className="detail-panel form-grid" onSubmit={submit}>
    <Field label="Họ và tên" name="displayName" readOnly value={p.displayName}/>
    <Field label="Email" name="email" readOnly value={p.email}/>
    <Field label="Số điện thoại" name="phone" readOnly value={p.phone || "Chưa cung cấp"}/>
    <Field label="Địa chỉ giao mặc định" name="address" readOnly value={p.address || "Chưa cung cấp"}/>
    <div className="wide"><h2>Trạng thái tài khoản</h2><Badge active={active}>{active ? "Hoạt động" : "Bị khóa"}</Badge>
      {p.statusChangedAt && <p className="muted">Cập nhật {dateText(p.statusChangedAt)} · {p.statusReason}</p>}</div>
    <Field name="reason" label={active ? "Lý do khóa tài khoản" : "Lý do mở lại tài khoản"} multiline required minLength={5} maxLength={200} error={state.error} hint="Từ 5 đến 200 ký tự."/>
    <SaveFooter state={state} back="/admin/khach-hang" reload={reload} label={active ? "Khóa tài khoản" : "Mở lại tài khoản"}/></form>
    <section className="admin-section"><h2>Đơn mua của khách</h2><OrderRows orders={orders.items}/>{pager}</section></>;
}

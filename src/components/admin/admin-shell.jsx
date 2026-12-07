"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession } from "../account/session";
import { Icon } from "../shop-ui";
import { Feedback } from "../account/form-ui";

const nav = [["don-hang", "Đơn hàng", "box"], ["san-pham", "Sản phẩm", "grid"],
  ["danh-muc", "Danh mục & thương hiệu", "rows"], ["bang-kich-co", "Bảng kích cỡ", "ruler"],
  ["khach-hang", "Khách hàng", "user"], ["ma-giam-gia", "Mã giảm giá", "tag"]];
function Navigation({ section, close }) {
  return <nav aria-label="Quản trị cửa hàng">{nav.map(([url, text, icon]) => <Link key={url} href={"/admin/" + url} onClick={close}
    aria-current={section === url || (section === "thuong-hieu" && url === "danh-muc") ? "page" : undefined}>
    {["box", "grid", "rows", "tag"].includes(icon) ? <Image unoptimized alt="" width={19} height={19} src={"/icons/" + icon + ".svg"}/> : <Icon name={icon}/>}
    {text}</Link>)}</nav>;
}
export function AdminShell({ children }) {
  const { logout } = useSession();
  const section = usePathname().split("/")[2] || "san-pham";
  return <div className="admin-shell"><a className="skip-link" href="#admin-content">Đến nội dung chính</a>
    <aside className="admin-side"><Link href="/admin" aria-label="CLOTHY quản trị">
      <Image unoptimized src="/icons/clothy-admin-logo.svg" width={143} height={44} alt="CLOTHY"/></Link>
      <p>Quản trị cửa hàng</p><Navigation section={section}/>
      <Link className="back-shop" href="/"><Image unoptimized src="/icons/back.svg" width={18} height={18} alt=""/>Về cửa hàng</Link>
    </aside>
    <div className="admin-work"><header className="admin-bar">
      <span className="desktop-brandline">CLOTHY　/　Vận hành cửa hàng</span>
      <details className="admin-mobile-nav"><summary><Icon name="menu"/> CLOTHY</summary>
        <div><Navigation section={section} close={(e) => { e.currentTarget.closest("details").open = false; }}/><Link href="/">Về cửa hàng</Link></div></details>
      <details className="admin-person"><summary><b>QT</b> Quản trị viên</summary>
        <div><Link href="/tai-khoan">Tài khoản của tôi</Link><button onClick={logout}>Đăng xuất</button></div></details>
    </header><main id="admin-content" className="admin-content">{children}</main></div></div>;
}
export function Heading({ title, description, action, eyebrow = "Quản trị" }) {
  return <header className="admin-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>
    {(description || action) && <div className="heading-actions"><p>{description}</p>{action}</div>}</header>;
}
export function Table({ label, heads, children, empty }) {
  return empty ? <p className="empty-note">Chưa có dữ liệu.</p> : <div className="table-scroll" role="region" tabIndex={0} aria-label={label}>
    <table className="admin-table"><thead><tr>{heads.map((h) => <th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function Badge({ active, children }) {
  return <span className={"state-badge" + (active ? " positive" : "")}>{children}</span>;
}
export function SaveFooter({ state, label = "Lưu thay đổi", back, reload, disabled = false }) {
  return <div className="save-footer"><Feedback message={state.notice} error={state.error}/>
    <div className="action-row">{back && <Link href={back} className="text-link">Quay lại</Link>}
      {state.error?.code === "STATE_CONFLICT" && reload && <button type="button" className="secondary-btn" onClick={reload}>Tải lại dữ liệu</button>}
      <button className="button" type="submit" disabled={disabled || state.busy}>{state.busy ? "Đang lưu…" : label}</button></div></div>;
}

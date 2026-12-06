"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { Brand, Icon } from "./shop-ui";
import { catalogUrl, parseCatalogQuery } from "@/lib/catalog-query.mjs";

export default function ShopHeader({ categories }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const inCatalog = pathname === "/tim-kiem" || pathname === "/danh-muc" || pathname.startsWith("/danh-muc/");
  const category = pathname.startsWith("/danh-muc/") ? pathname.split("/")[2] : undefined;
  const searchHref = inCatalog ? catalogUrl("/tim-kiem", parseCatalogQuery(params, category).filters) : "/tim-kiem";
  const menu = useRef(null);
  const links = [{ href: "/danh-muc", name: "Tất cả sản phẩm" },
    ...categories.map((c) => ({ href: "/danh-muc/" + c.id, name: c.name }))];
  const navLinks = links.map(({ href, name }) => (
    <Link href={href} key={href} aria-current={pathname === href ? "page" : undefined}
      onClick={() => { if (menu.current) menu.current.open = false; }}>{name}</Link>
  ));
  return (
    <header className="masthead">
      <div className="shell header-inner">
        <details className="mobile-menu" ref={menu} onKeyDown={(e) => {
          if (e.key === "Escape") {
            menu.current.open = false;
            menu.current.querySelector("summary").focus();
          }
        }}>
          <summary aria-label="Danh mục sản phẩm"><Icon name="menu" /></summary>
          <nav aria-label="Danh mục trên điện thoại">{navLinks}<Link href="/tai-khoan" onClick={() => { menu.current.open = false; }}>Tài khoản</Link></nav>
        </details>
        <Brand />
        <nav className="main-nav" aria-label="Danh mục">{navLinks}</nav>
        <div className="utilities">
          <Link href={searchHref} className="utility" aria-label="Tìm kiếm"><Icon name="search" /><span>Tìm kiếm</span></Link>
          <Link href="/tai-khoan" className="utility account" aria-label="Tài khoản"><Icon name="user" /><span>Tài khoản</span></Link>
<Link
  href="/gio-hang"
  className="utility"
  aria-current={pathname === "/gio-hang" ? "page" : undefined}
  aria-label="Giỏ hàng"
>
  <Icon name="bag" />
  <span>Giỏ hàng</span>
</Link>        </div>
      </div>
    </header>
  );
}

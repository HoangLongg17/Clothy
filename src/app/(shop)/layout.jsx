import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import ShopHeader from "@/components/shop-header";
import { Brand } from "@/components/shop-ui";
import { getCategories } from "@/lib/server/catalog";

async function CatalogHeader() {
  await connection();
  // The search and all-products links remain available if navigation data fails to load.
  const categories = await getCategories().catch(() => []);
  return <ShopHeader categories={categories} />;
}

export default function ShopLayout({ children }) {
  return <>
    <a href="#content" className="skip-link">Đến nội dung chính</a>
    <Suspense fallback={<header className="masthead"><div className="shell header-inner"><Brand /></div></header>}>
      <CatalogHeader />
    </Suspense>
    <main id="content">{children}</main>
    <footer className="shop-footer">
      <div className="shell footer-inner">
        <div><Brand /><p>Thời trang thường nhật</p></div>
        <nav aria-label="Cuối trang"><Link href="/danh-muc">Danh mục</Link><span aria-hidden="true">/</span><Link href="/tai-khoan">Tài khoản</Link><span aria-hidden="true">/</span><Link href="/tai-khoan/don-hang">Đơn hàng</Link></nav>
      </div>
    </footer>
  </>;
}

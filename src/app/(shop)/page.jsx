import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { connection } from "next/server";
import { EmptyState, Icon, ProductGrid } from "@/components/shop-ui";
import { getLatestProducts } from "@/lib/server/catalog";

async function LatestProducts() {
  await connection();
  const products = await getLatestProducts();
  return products.length ? <ProductGrid products={products} home /> : (
    <EmptyState title="Chưa có sản phẩm mới" href="/danh-muc" action="Khám phá danh mục">
      Các sản phẩm mới sẽ xuất hiện tại đây khi được công bố.
    </EmptyState>
  );
}

export default function HomePage() {
  return (
    <>
      <section className="hero" aria-labelledby="collection-title">
        <div className="hero-copy">
          <p className="eyebrow">Bộ sưu tập thường nhật</p>
          <h1 id="collection-title">Đẹp giản dị,<em>mặc mỗi ngày.</em></h1>
          <p className="hero-description">Áo thun, sơ mi và quần suông dễ phối<br /> cho nhịp sống hằng ngày.</p>
          <Link href="/danh-muc" className="button">Khám phá bộ sưu tập <Icon name="right" /></Link>
        </div>
        <picture className="hero-photo">
          <source media="(max-width: 700px)" srcSet="/images/bo-suu-tap-mobile-v1.jpg" />
          <Image src="/images/bo-suu-tap-home-v1.jpg" alt="Bộ sưu tập thời trang thường nhật của CLOTHY"
            width={729} height={510} loading="eager" fetchPriority="high" unoptimized />
        </picture>
      </section>
      <section className="shell home-products" aria-labelledby="latest-title">
        <p className="eyebrow">Cửa hàng CLOTHY</p>
        <div className="section-heading">
          <h2 id="latest-title">Lựa chọn thường nhật</h2>
          <Link href="/danh-muc" className="text-link">Xem tất cả <Icon name="right" /></Link>
        </div>
        <Suspense fallback={<p className="loading-state" role="status">Đang tải sản phẩm mới…</p>}>
          <LatestProducts />
        </Suspense>
      </section>
    </>
  );
}

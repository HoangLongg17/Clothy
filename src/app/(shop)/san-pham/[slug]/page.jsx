import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getProduct } from "@/lib/server/catalog";
import { Breadcrumbs, Icon, Price, ProductPhoto } from "@/components/shop-ui";

export default async function ProductPage({ params }) {
  await connection();
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const categoryUrl = "/danh-muc/" + product.categoryId;
  return (
    <div className="shell product-detail">
      <Breadcrumbs items={[{ name: product.category, href: categoryUrl }, { name: product.name }]} />
      <article className="detail-layout">
        <ProductPhoto product={product} slot="detail" />
        <div className="detail-copy">
          <p className="eyebrow">{product.brand}</p>
          <h1>{product.name}</h1>
          <Price value={product.priceVnd} />
          {product.description && <p className="description">{product.description}</p>}
          <p className={product.soldOut ? "availability sold" : "availability"}>{product.soldOut ? "Hết hàng" : "Còn hàng"}</p>
          <Link className="text-link" href={categoryUrl}>Xem thêm trong danh mục {product.category} <Icon name="right" /></Link>
        </div>
      </article>
    </div>
  );
}

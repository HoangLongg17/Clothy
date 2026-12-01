import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getProduct, matchesVariant } from "@/lib/server/catalog";
import { parseCatalogQuery } from "@/lib/catalog-query.mjs";
import { Breadcrumbs, Icon, Price, ProductPhoto } from "@/components/shop-ui";

export default async function ProductPage({ params, searchParams }) {
  await connection();
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const { filters } = parseCatalogQuery(await searchParams);
  const selected = filters.size || filters.color;
  const variant = selected && product.variants.find((v) => matchesVariant(v, filters));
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
          {selected && <p className="variant-selection">{variant
            ? [filters.size && "Kích cỡ " + variant.size, filters.color && "Màu " + variant.colorName].filter(Boolean).join(" · ")
            : "Lựa chọn trước đó hiện không còn hàng."}</p>}
          <Link className="text-link" href={categoryUrl}>Xem thêm trong danh mục {product.category} <Icon name="right" /></Link>
        </div>
      </article>
    </div>
  );
}

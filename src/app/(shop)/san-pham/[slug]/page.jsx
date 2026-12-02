import { cache } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getProduct } from "@/lib/server/catalog";
import { productMetadata } from "@/lib/server/product-metadata.mjs";
import { catalogUrl, parseCatalogQuery } from "@/lib/catalog-query.mjs";
import { Breadcrumbs, Icon, Price } from "@/components/shop-ui";
import ProductGallery from "@/components/product-gallery";
import ProductChoices from "@/components/product-choices";
import ProductSizing from "@/components/product-sizing";

// Share the published product between the head and body for this request only.
const readPageProduct = cache(async (slug) => {
  await connection();
  const product = await getProduct(slug);
  if (!product) notFound();
  return product;
});

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return productMetadata(await readPageProduct(slug));
}

export default async function ProductPage({ params, searchParams }) {
  const { slug } = await params;
  const product = await readPageProduct(slug);
  const query = await searchParams;
  const { filters } = parseCatalogQuery(query);
  if (query["tu-van"] === "size") {
    const returnHref = catalogUrl("/san-pham/" + slug, { size: filters.size, color: filters.color });
    return <ProductSizing product={product} colorCode={filters.color || null} returnHref={returnHref} />;
  }
  const emulator = process.env.FIRESTORE_EMULATOR_HOST && /^demo-/.test(process.env.FIREBASE_PROJECT_ID)
    ? { projectId: process.env.FIREBASE_PROJECT_ID, host: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099" } : null;
  const categoryUrl = "/danh-muc/" + product.categoryId;
  return (
    <div className="shell product-detail">
      <Breadcrumbs items={[{ name: product.category, href: categoryUrl }, { name: product.name }]} />
      <article className="detail-layout">
        <ProductGallery images={product.images} />
        <div className="detail-copy">
          <p className="eyebrow">{product.brand}</p>
          <h1>{product.name}</h1>
          <Price value={product.priceVnd} />
          {product.description && <p className="description">{product.description}</p>}
          <ProductChoices key={slug} slug={slug} name={product.name} brand={product.brand} chart={product.sizeChart}
            variants={product.variants} soldOut={product.soldOut} emulator={emulator}
            initialSelection={{ size: filters.size, color: filters.color }} />
          <p className="shipping-note"><Icon name="truck" />Phí giao hàng 25.000 ₫ mỗi đơn.</p>
        </div>
      </article>
    </div>
  );
}

import MeasurementForm from "./measurement-form";
import { Breadcrumbs, ProductPhoto } from "./shop-ui";

export default function ProductSizing({ product, colorCode, returnHref }) {
  return <div className="shell product-sizing">
    <Breadcrumbs items={[{ name: product.name, href: returnHref }, { name: "Tư vấn size" }]} />
    <div className="sizing-layout">
      <figure className="sizing-photo">
        <ProductPhoto product={product} slot="detail" />
        <figcaption>{product.name} · {product.brand}</figcaption>
      </figure>
      <section className="sizing-guide" aria-labelledby="sizing-title">
        <p className="eyebrow">{product.name}</p>
        <h1 id="sizing-title">Tư vấn chọn size</h1>
        <MeasurementForm key={product.id + "/" + (colorCode ?? "")} productId={product.id}
          initialChart={product.sizeChart} colorCode={colorCode} returnHref={returnHref} />
      </section>
    </div>
  </div>;
}

import Link from "next/link";
import { measurementGuide } from "@/lib/size-chart.mjs";
import MeasurementForm from "./measurement-form";
import { Breadcrumbs, Icon, ProductPhoto } from "./shop-ui";
import SizeTable from "./size-table";

export default function ProductSizing({ product, returnHref }) {
  const chart = product.sizeChart;
  const { label, instruction } = measurementGuide(chart);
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
        {instruction && <p className="sizing-instruction">{instruction}</p>}
        {chart.rows.length > 0 && <MeasurementForm key={product.id} label={label}
          example={chart.measureType === "WAIST" ? "72" : "92"} />}
        <SizeTable rows={chart.rows} measurement={label} showCaption />
        <Link className="text-link sizing-return" href={returnHref}>Về trang sản phẩm <Icon name="right" /></Link>
        {chart.rows.length > 0 && <p className="sizing-privacy">Số đo chỉ dùng cho lần tư vấn này.</p>}
      </section>
    </div>
  </div>;
}

import Link from "next/link";
import Image from "next/image";

export function Icon({ name }) {
  return <span aria-hidden="true" className="icon" style={{ "--icon": `url(/icons/${name}.svg)` }} />;
}

export function Brand() {
  return <Link className="brand" aria-label="CLOTHY · Trang chủ" href="/">CLOTHY</Link>;
}

const vnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
export function Price({ value }) {
  return <span className="price">{vnd.format(value)}</span>;
}

// These four bundled photos have art-directed crops in the original design.
// Other catalog images use the first file supplied by their Firestore document.
const croppedPhotos = new Set([
  "ao-thun-co-tron-v1.jpg", "ao-khoac-nhe-v1.jpg", "ao-so-mi-xanh-v1.jpg", "quan-suong-nau-v1.jpg",
]);

export function ProductPhoto({ product, slot, eager = false }) {
  const { file, alt } = product.image;
  const base = "/images/" + file;
  const isDetail = slot === "detail";
  const hasCrops = croppedPhotos.has(file);
  const crop = (kind) => base.replace("-v1.jpg", "-" + kind + "-v1.jpg");
  const src = hasCrops && !isDetail ? crop(slot) : base;
  return (
    <picture className={isDetail ? "detail-photo" : "card-photo"}>
      {hasCrops && <source media="(max-width: 700px)" srcSet={crop(isDetail ? "detail-mobile" : "mobile")} />}
      <Image src={src} alt={alt} width={isDetail ? 645 : 300} height={isDetail ? 544 : 288}
        loading={isDetail || eager ? "eager" : "lazy"} unoptimized />
    </picture>
  );
}

export function ProductGrid({ products, home = false, size, color }) {
  const selection = {};
  if (size) selection.size = size;
  if (color) selection.color = color;
  return (
    <ul className={home ? "product-grid home-grid" : "product-grid"}>
      {products.map((p, index) => (
        <li key={p.id}>
          <Link href={{ pathname: `/san-pham/${p.id}`, query: selection }} className="product-card">
            <div className="card-image">
              <ProductPhoto product={p} slot={home ? "home" : "grid"} eager={!home && index < 3} />
              {p.soldOut && <span className="sold-badge">Hết hàng</span>}
            </div>
            <span className="card-brand">{p.brand}</span>
            <span className="card-name">{p.name}</span>
            <Price value={p.priceVnd} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Breadcrumbs({ items }) {
  return (
    <nav className="crumbs" aria-label="Đường dẫn">
      <Link href="/">Trang chủ</Link>
      {items.map(({ name, href }) => <span key={name}>
        <span className="slash" aria-hidden="true">/</span>
        {href ? <Link href={href}>{name}</Link> : <span aria-current="page">{name}</span>}
      </span>)}
    </nav>
  );
}

export function EmptyState({ title, children, href = "/", action = "Về trang chủ" }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      <Link className="text-link" href={href}>{action}<Icon name="right" /></Link>
    </div>
  );
}

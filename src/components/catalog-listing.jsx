import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, EmptyState, Icon, ProductGrid } from "./shop-ui";
import { getCategories, getListing, PAGE_SIZE, searchKey } from "@/lib/server/catalog";

const swatchColors = { den: "#292725", trang: "#f9f7f2", nau: "#84604c", xanh: "#83a7c2" };

function listingUrl(path, state, change = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...state, ...change })) {
    if (value && !(key === "page" && value === 1)) query.set(key, String(value));
  }
  return query.size ? path + "?" + query : path;
}

function Filters({ products, path, state }) {
  const brands = new Map(products.map((p) => [p.brandId, p.brand]));
  const variants = products.flatMap((p) => p.variants);
  const colors = new Map(variants.map((v) => [v.colorCode, v.colorName]));
  const sizes = ["XS", "S", "M", "L", "XL", "XXL"].filter((size) => variants.some((v) => v.size === size));
  const groups = [
    ["brand", "Thương hiệu", Array.from(brands)],
    ["size", "Kích cỡ", sizes.map((size) => [size, size])],
    ["color", "Màu sắc", Array.from(colors)],
  ];
  return <div className="filter-list">
    {groups.map(([key, label, options]) => options.length > 0 && (
      <div className="filter-group" data-kind={key} key={key}>
        <h3>{label}</h3>
        <div className="filter-options">{options.map(([value, name]) => {
          const selected = state[key] === value;
          return <Link key={value} aria-label={label + " " + name} aria-current={selected ? "true" : undefined}
            href={listingUrl(path, state, { [key]: selected ? "" : value, page: 1 })}>
            {key === "color" && Object.hasOwn(swatchColors, value) &&
              <span className="swatch" aria-hidden="true" style={{ backgroundColor: swatchColors[value] }} />}
            {name}
          </Link>;
        })}</div>
      </div>
    ))}
    <Link href={path} className="text-link reset-link">Xóa bộ lọc <Icon name="right" /></Link>
  </div>;
}

function SearchForm({ query }) {
  return (
    <form className="search-form" action="/tim-kiem" role="search">
      <label htmlFor="product-query" className="sr-only">Tên sản phẩm</label><Icon name="search" />
      <input id="product-query" type="search" name="q" maxLength={80} defaultValue={query} key={query}
        placeholder="Nhập tên sản phẩm" />
      <button className="button" type="submit">Tìm kiếm</button>
    </form>
  );
}

export default async function CatalogListing({ slug, searchParams, search = false }) {
  await connection();
  const params = await searchParams;
  const category = slug && (await getCategories()).find((c) => c.id === slug);
  if (slug && !category) notFound();
  const path = search ? "/tim-kiem" : category ? "/danh-muc/" + category.id : "/danh-muc";
  const title = search ? "Tìm kiếm sản phẩm" : category?.name || "Tất cả sản phẩm";
  const state = Object.fromEntries(["q", "brand", "size", "color"].map((key) =>
    [key, typeof params[key] === "string" ? params[key].slice(0, 80).trim() : ""]));
  const keyword = searchKey(state.q);
  const products = await getListing(category?.id);
  const matched = products.filter((product) => {
    if (!product.nameKey.startsWith(keyword) || (state.brand && product.brandId !== state.brand)) return false;
    if (!state.size && !state.color) return true;
    return product.variants.some((v) => v.stock > 0 &&
      (!state.size || v.size === state.size) && (!state.color || v.colorCode === state.color));
  });
  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const filters = <Filters products={products} path={path} state={state} />;
  const filtered = Object.values(state).some(Boolean);
  return (
    <div className="shell listing">
      <Breadcrumbs items={[{ name: title }]} />
      <h1>{title}</h1>
      {search && <SearchForm query={state.q} />}
      <div className="listing-layout">
        <aside className="desktop-filters" aria-label="Bộ lọc sản phẩm"><h2>Bộ lọc</h2>{filters}</aside>
        <section className="results" aria-label="Sản phẩm">
          <div className="result-bar">
            <details className="mobile-filters"><summary>Bộ lọc <Icon name="filter" /></summary>{filters}</details>
            <strong>{matched.length} sản phẩm</strong>
            <span className="sort-caption">Sắp xếp theo tên A–Z</span>
          </div>
          {matched.length ? <ProductGrid products={matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} /> : (
            <EmptyState title={filtered ? "Không tìm thấy sản phẩm" : "Chưa có sản phẩm"}
              href={filtered ? path : category ? "/danh-muc" : "/"}
              action={filtered ? "Xóa điều kiện" : category ? "Xem tất cả sản phẩm" : "Về trang chủ"}>
              {filtered ? "Bạn có thể đổi từ khóa hoặc xóa điều kiện để tìm lại." :
                category ? "Danh mục này hiện chưa có sản phẩm được công bố." : "Cửa hàng hiện chưa có sản phẩm được công bố."}
            </EmptyState>
          )}
          {pages > 1 && <nav className="pagination" aria-label="Phân trang sản phẩm">
            {page > 1 && <Link href={listingUrl(path, state, { page: page - 1 })}>Trang trước</Link>}
            <span>Trang {page} / {pages}</span>
            {page < pages && <Link href={listingUrl(path, state, { page: page + 1 })}>Trang sau</Link>}
          </nav>}
        </section>
      </div>
    </div>
  );
}

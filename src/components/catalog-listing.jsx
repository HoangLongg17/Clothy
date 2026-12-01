import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Breadcrumbs, EmptyState, Icon, ProductGrid } from "./shop-ui";
import { catalogUrl, MAX_QUERY_LENGTH, parseCatalogQuery } from "@/lib/catalog-query.mjs";
import { getCategories, PAGE_SIZE, searchCatalog } from "@/lib/server/catalog";
import { colorSwatches } from "@/lib/product-options.mjs";

const labels = { q: "Từ khóa", category: "Danh mục", brand: "Thương hiệu", size: "Kích cỡ", color: "Màu sắc" };

function Filters({ options, path, filters, scoped }) {
  const keys = scoped ? ["brand", "size", "color"] : ["brand", "size", "color", "category"];
  return <div className="filter-list">
    {keys.filter((key) => options[key].length).map((key) => (
      <div className="filter-group" data-kind={key} key={key}>
        <h3>{labels[key]}</h3>
        <div className="filter-options">
          {options[key].map(([value, name]) => {
            const selected = filters[key] === value;
            return <Link key={value} aria-label={labels[key] + " " + name} aria-current={selected || undefined}
              href={catalogUrl(path, { ...filters, [key]: selected ? "" : value })}>
              {key === "color" && Object.hasOwn(colorSwatches, value) &&
                <span className="swatch" aria-hidden="true" style={{ backgroundColor: colorSwatches[value] }} />}
              {name}
            </Link>;
          })}
        </div>
      </div>
    ))}
    <Link href={path} className="text-link reset-link">Xóa bộ lọc <Icon name="right" /></Link>
  </div>;
}

function SearchForm({ filters, error }) {
  return (
    <form className="catalog-search" action="/tim-kiem" role="search">
      <label htmlFor="product-query" className="search-label">Từ khóa tìm kiếm</label>
      <div className="search-form">
        <Icon name="search" />
        <input id="product-query" type="search" name="q" maxLength={MAX_QUERY_LENGTH}
          defaultValue={filters.q} key={filters.q} placeholder="Nhập tên sản phẩm"
          aria-invalid={error ? true : undefined} aria-describedby={error ? "query-error" : undefined} />
        {["category", "brand", "size", "color"].filter((key) => filters[key]).map((key) =>
          <input key={key} type="hidden" name={key} value={filters[key]} />)}
        <button className="button" type="submit">Tìm kiếm</button>
      </div>
      {error && <p id="query-error" role="alert">{error.message}</p>}
      <Link className="text-link search-example" href={catalogUrl("/tim-kiem", { ...filters, q: "áo th" })}>
        Thử tìm “áo th” <Icon name="right" />
      </Link>
    </form>
  );
}

function AppliedFilters({ path, filters, options, scoped, search }) {
  const keys = Object.keys(labels).filter((key) => filters[key] && !(key === "category" && scoped));
  if (!keys.length || (search && keys.length === 1 && keys[0] === "q")) return null;
  return (
    <nav className="applied-filters" aria-label="Điều kiện đang dùng">
      <ul>{keys.map((key) => {
        const value = filters[key];
        const label = options[key]?.find(([id]) => id === value)?.[1] ?? value;
        const remove = `Bỏ ${labels[key].toLowerCase()} ${label}`;
        return <li key={key}><Link href={catalogUrl(path, { ...filters, [key]: "" })} title={remove} aria-label={remove}>
          {key === "q" ? `“${value}”` : label}
        </Link></li>;
      })}</ul>
      <Link href={path} className="text-link clear-applied">Xóa lọc <Icon name="right" /></Link>
    </nav>
  );
}

function Pagination({ path, filters, page, pages }) {
  if (pages < 2) return null;
  const links = [];
  let previous = 0;
  const numbers = pages <= 5 ? Array.from({ length: pages }, (_, i) => i + 1) :
    [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages);
  for (const n of numbers) {
    if (n > previous + 1) links.push(<span aria-hidden="true" key={`gap-${n}`}>…</span>);
    links.push(n === page
      ? <span key={n} aria-current="page" aria-label={`Trang ${n}`}>{n}</span>
      : <Link key={n} aria-label={`Trang ${n}`} href={catalogUrl(path, filters, n)}>{n}</Link>);
    previous = n;
  }
  return <nav className="pagination" aria-label="Phân trang sản phẩm">
    {page > 1 && <Link rel="prev" aria-label="Trang trước" href={catalogUrl(path, filters, page - 1)}>
      <Icon name="right" /><span>Trang trước</span>
    </Link>}
    {links}
    {page < pages && <Link rel="next" aria-label="Trang sau" href={catalogUrl(path, filters, page + 1)}>
      <span>Trang sau</span><Icon name="right" />
    </Link>}
  </nav>;
}

export default async function CatalogListing({ slug, searchParams, search = false }) {
  await connection();
  const { filters, page, error } = parseCatalogQuery(await searchParams, slug);
  const category = slug && (await getCategories()).find((c) => c.id === slug);
  if (slug && !category) notFound();
  const path = search ? "/tim-kiem" : category ? "/danh-muc/" + category.id : "/danh-muc";
  const title = search ? "Tìm kiếm sản phẩm" : category?.name || "Tất cả sản phẩm";
  const heading = <><Breadcrumbs items={[{ name: title }]} /><h1>{title}</h1></>;
  if (error) {
    return <div className="shell listing">{heading}
      {(search || error.field === "q") && <SearchForm filters={filters} error={error.field === "q" && error} />}
      {error.field !== "q" && <p className="query-error" role="alert">{error.message}</p>}
      <Link className="text-link" href={path}>Xóa điều kiện <Icon name="right" /></Link>
    </div>;
  }

  const { items, total, options } = await searchCatalog(filters, page, { withOptions: true });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > pages) redirect(catalogUrl(path, filters, pages));
  const controls = <Filters options={options} path={path} filters={filters} scoped={!!slug} />;
  const filtered = filters.q || filters.brand || filters.size || filters.color || (!slug && filters.category);
  return (
    <div className="shell listing">
      {heading}
      {search && <SearchForm filters={filters} />}
      <div className="listing-layout">
        <aside className="desktop-filters" aria-label="Bộ lọc sản phẩm"><h2>Bộ lọc</h2>{controls}</aside>
        <section className="results" aria-label="Sản phẩm">
          <div className="result-bar">
            <details className="mobile-filters" key={catalogUrl(path, filters)}><summary>Bộ lọc <Icon name="filter" /></summary>{controls}</details>
            <strong>{total} sản phẩm</strong>
            <span className="sort-caption">Sắp xếp theo tên A–Z</span>
          </div>
          <AppliedFilters path={path} filters={filters} options={options} scoped={!!slug} search={search} />
          {items.length > 0 ? <ProductGrid products={items} size={filters.size} color={filters.color} /> :
            filtered ? <div className="no-matches">
              <Icon name="search" /><h2>Chưa tìm thấy sản phẩm</h2>
              <p>Thử từ khóa ngắn hơn hoặc xóa điều kiện lọc.</p>
              <Link className="button" href={slug ? path : "/danh-muc"}>{slug ? "Xóa điều kiện" : "Xem tất cả sản phẩm"}</Link>
            </div> : <EmptyState title="Chưa có sản phẩm" href={category ? "/danh-muc" : "/"}
              action={category ? "Xem tất cả sản phẩm" : "Về trang chủ"}>
              {category ? "Danh mục này hiện chưa có sản phẩm được công bố." : "Cửa hàng hiện chưa có sản phẩm được công bố."}
            </EmptyState>}
          <Pagination path={path} filters={filters} page={page} pages={pages} />
        </section>
      </div>
    </div>
  );
}

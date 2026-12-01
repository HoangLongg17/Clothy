import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { catalogUrl, parseCatalogQuery, searchKey } from "../../src/lib/catalog-query.mjs";
import { catalogDb } from "../../src/lib/server/firebase-admin.js";
import { searchCatalog } from "../../src/lib/server/catalog/index.js";
import { syncCatalogNameKeys } from "../../scripts/sync-catalog-name-keys.mjs";

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("Các kiểm thử tìm kiếm cần Firestore Emulator trên localhost.");
}
process.env.FIREBASE_PROJECT_ID = "demo-search-" + randomUUID().slice(0, 8);
const db = catalogDb();
const ids = (result) => result.items.map((p) => p.id);
const fixtureId = (n) => "mau-" + String(n).padStart(2, "0");

before(async () => {
  const batch = db.batch();
  const put = (path, data) => batch.set(db.doc(path), data);
  for (const category of ["ao", "quan"]) {
    put("categories/" + category, { name: category === "ao" ? "Áo" : "Quần", active: true });
    for (const brand of ["a", "b"]) put(`sizeCharts/${brand}~${category}`, { brandId: brand, categoryId: category });
  }
  for (const brand of ["a", "b"]) put("brands/" + brand, { name: "Thương hiệu " + brand.toUpperCase(), active: true });
  function product(id, name, variants, { brand = "a", category = "ao", status = "ACTIVE" } = {}) {
    put("products/" + id, {
      name, nameKey: searchKey(name), brandId: brand, categoryId: category, sizeChartId: brand + "~" + category,
      status, publishedAt: Timestamp.fromMillis(1000), priceVnd: 200000, images: [{ file: "ao-thun-co-tron-v1.jpg", alt: name }],
    });
    for (const [size, colorCode, stock, active = true] of variants) {
      put(`variants/${id}~${size}~${colorCode}`, {
        productId: id, size, colorCode, colorName: colorCode === "den" ? "Đen" : "Trắng", active, stock,
      });
    }
  }
  product("ao-thun", "Áo thun cổ tròn", [["M", "den", 1], ["L", "den", 2], ["M", "trang", 3]]);
  product("ao-khoac", "Áo khoác nhẹ", [["M", "trang", 2], ["L", "den", 1], ["M", "den", 9, false]]);
  product("ao-het", "Áo hết hàng", [["M", "den", 0], ["S", "den", 3, false]]);
  product("ao-nhap", "Áo thun nháp", [["M", "den", 2]], { status: "DRAFT" });
  product("ao-khac", "Áo kiểu", [["M", "den", 2]], { brand: "b" });
  product("quan-den", "Quần đen", [["M", "den", 2]], { category: "quan" });
  product("dam-do", "Đầm đỏ", [["S", "trang", 1]], { brand: "b" });
  for (let n = 1; n <= 26; n++) {
    product(fixtureId(n), "Mẫu ghép", [["M", n === 26 ? "den" : "trang", 1]], { brand: "b" });
  }
  await batch.commit();
});
after(() => db.terminate());

test("FR-03 · matches only normalized prefixes, including decomposed Vietnamese and Đ", async () => {
  for (const q of [" AO   TH ", "ÁO TH", "áo th".normalize("NFD")]) {
    assert.deepEqual(ids(await searchCatalog({ q })), ["ao-thun"]);
  }
  assert.deepEqual(ids(await searchCatalog({ q: "DAM  Đ" })), ["dam-do"]);
  assert.deepEqual(ids(await searchCatalog({ q: "thun" })), []);
  assert.deepEqual(ids(await searchCatalog({ q: "   ", category: "quan" })), ["quan-den"]);
});

test("FR-03 · validates 80 characters on the server and preserves filters when resubmitting a search", () => {
  assert.equal(parseCatalogQuery({ q: "a".repeat(80) }).error, null);
  assert.equal(parseCatalogQuery(new URLSearchParams({ q: "đ".repeat(81) })).error.field, "q");
  const { filters, page } = parseCatalogQuery(new URLSearchParams("q=áo&brand=a&size=M&color=den&page=2"), "ao");
  assert.equal(page, 2);
  assert.equal(catalogUrl("/tim-kiem", filters), "/tim-kiem?q=%C3%A1o&category=ao&brand=a&size=M&color=den");
  assert.equal(parseCatalogQuery({ size: ["S", "M"] }).error.field, "size");
  assert.equal(parseCatalogQuery({ page: "0" }).error.field, "page");
});

test("FR-04 · filters the same in-stock active SKU, includes sold-out items only for ordinary browsing", async () => {
  const scope = { q: "áo", category: "ao", brand: "a" };
  const plain = await searchCatalog(scope);
  assert.deepEqual(ids(plain), ["ao-het", "ao-khoac", "ao-thun"]);
  assert.equal(plain.items[0].soldOut, true);
  for (const options of [{}, { withOptions: true }]) {
    assert.deepEqual(ids(await searchCatalog({ ...scope, size: "M", color: "den" }, 1, options)), ["ao-thun"]);
  }
  assert.deepEqual(ids(await searchCatalog({ ...scope, color: "den" })), ["ao-khoac", "ao-thun"]);
  assert.deepEqual(ids(await searchCatalog({ ...scope, size: "M" })), ["ao-khoac", "ao-thun"]);
  const mediumBlack = db.doc("variants/ao-thun~M~den");
  await mediumBlack.update({ stock: 0 });
  try {
    assert.deepEqual(ids(await searchCatalog({ ...scope, size: "M", color: "den" })), []);
    assert.equal((await searchCatalog(scope)).items.find((p) => p.id === "ao-thun").soldOut, false);
  } finally {
    await mediumBlack.update({ stock: 1 });
  }
});

test("FR-04 · finds matches beyond the first Firestore batch before paginating and orders equal names by ID", async () => {
  const scope = { q: "mau gh", brand: "b", category: "ao" };
  assert.deepEqual(ids(await searchCatalog({ ...scope, size: "M", color: "den" })), [fixtureId(26)]);
  const pages = await Promise.all([1, 2, 3].map((page) => searchCatalog(scope, page)));
  assert.deepEqual(pages.map((p) => p.hasNext), [true, true, false]);
  assert.deepEqual(pages.map((p) => p.items.length), [12, 12, 2]);
  assert.deepEqual(pages.flatMap(ids), Array.from({ length: 26 }, (_, i) => fixtureId(i + 1)));
});

test("FR-05 · paginates filtered results identically on the web and API and resets the page on a filter change", async () => {
  const filters = { q: "mau gh", brand: "b", category: "ao", color: "trang", size: "M" };
  const seen = [];
  for (const page of [1, 2, 3]) {
    const [api, web] = await Promise.all([searchCatalog(filters, page), searchCatalog(filters, page, { withOptions: true })]);
    assert.deepEqual(ids(web), ids(api));
    assert.equal(web.total, 25);
    assert.equal(web.items.length, page < 3 ? 12 : 1);
    assert.equal(web.hasNext, page < 3);
    assert.equal(api.hasNext, web.hasNext);
    seen.push(...ids(web));
  }
  assert.deepEqual(seen, Array.from({ length: 25 }, (_, index) => fixtureId(index + 1)));
  const next = new URL(catalogUrl("/tim-kiem", filters, 2), "http://localhost");
  assert.deepEqual(parseCatalogQuery(next.searchParams), { filters, page: 2, error: null });
  const changed = new URL(catalogUrl("/tim-kiem", { ...filters, color: "den" }), next);
  assert.equal(parseCatalogQuery(changed.searchParams).page, 1);
  assert.deepEqual(ids(await searchCatalog({ ...filters, color: "den" })), [fixtureId(26)]);
});

test("FR-03 · backfills missing and stale keys without changing the product or rewriting valid keys", async () => {
  const source = (await db.doc("products/dam-do").get()).data();
  const legacy = db.doc("products/nhap-cu");
  const { nameKey: oldKey, ...copy } = source;
  await legacy.create({ ...copy, name: "Đồ nhập cũ" });
  await db.doc("variants/nhap-cu~S~den").create({ productId: "nhap-cu", size: "S", colorCode: "den", colorName: "Đen", active: true, stock: 1 });
  await db.doc("products/dam-do").update({ nameKey: oldKey.toUpperCase() });
  assert.equal(await syncCatalogNameKeys(db), 2);
  assert.equal(await syncCatalogNameKeys(db), 0);
  assert.deepEqual(ids(await searchCatalog({ q: " DO   NHAP " })), ["nhap-cu"]);
  const saved = (await legacy.get()).data();
  assert.equal(saved.priceVnd, source.priceVnd);
  assert.equal(saved.nameKey, "do nhap cu");
});

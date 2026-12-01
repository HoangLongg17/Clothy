import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Timestamp } from "firebase-admin/firestore";
import { catalogDb } from "../../src/lib/server/firebase-admin.js";
import { getProduct } from "../../src/lib/server/catalog/index.js";
import { addProductToCart, getCartRevision } from "../../src/lib/server/product-cart.js";
import { productOptions } from "../../src/lib/product-options.mjs";

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("Kiểm thử sản phẩm cần Firestore Emulator cục bộ.");
}
process.env.FIREBASE_PROJECT_ID = "demo-detail-" + randomUUID().slice(0, 8);
const db = catalogDb();
const slug = "ao-thun";
const sku = "ao-thun~M~den";
const rows = [
  { size: "S", minCm: 84, maxCm: 90 }, { size: "M", minCm: 90, maxCm: 96 }, { size: "L", minCm: 96, maxCm: 102 },
];

before(async () => {
  const batch = db.batch();
  const put = (path, data) => batch.set(db.doc(path), data);
  put("categories/ao", { name: "Áo", measureType: "CHEST", active: true });
  put("brands/a", { name: "Thương hiệu A", active: true });
  put("sizeCharts/a~ao", { brandId: "a", categoryId: "ao", measureType: "CHEST", instruction: "Đo vòng ngực.", rows: [...rows].reverse() });
  const product = {
    name: "Áo thun", nameKey: "ao thun", priceVnd: 200000, description: "Áo thun cổ tròn.", categoryId: "ao", brandId: "a",
    sizeChartId: "a~ao", status: "ACTIVE", publishedAt: Timestamp.fromMillis(1000),
    images: [{ file: "truoc.jpg", alt: "Mặt trước" }, { fileName: "sau.jpg", alt: "Mặt sau" }, { file: "../ngoai.jpg" }],
  };
  put("products/" + slug, product);
  put("products/ao-an", { ...product, status: "HIDDEN" });
  for (const [size, colorCode, colorName, stock, active] of [
    ["M", "den", "Đen", 2, true], ["M", "trang", "Trắng", 2, true], ["L", "den", "Đen", 0, true], ["S", "xanh", "Xanh", 9, false],
  ]) {
    put(`variants/${slug}~${size}~${colorCode}`, { productId: slug, size, colorCode, colorName, stock, active });
  }
  put("users/khach", { status: "ACTIVE", cartRevision: 0 });
  put("users/khoa", { status: "LOCKED", cartRevision: 0 });
  await batch.commit();
});
after(() => db.terminate());

test("FR-06 · returns the published gallery, applicable chart in measurement order and active SKUs", async () => {
  const p = await getProduct(slug);
  assert.deepEqual(p.images, [{ file: "truoc.jpg", alt: "Mặt trước" }, { file: "sau.jpg", alt: "Mặt sau" }]);
  assert.deepEqual(p.sizeChart, { measureType: "CHEST", instruction: "Đo vòng ngực.", rows });
  assert.deepEqual(p.variants.map((v) => v.id).sort(), ["ao-thun~L~den", sku, "ao-thun~M~trang"]);
  assert.equal(await getProduct("ao-an"), null);
  assert.equal(await getProduct("khong-co"), null);
});

test("FR-06 · default and incoming selections distinguish missing, zero-stock and in-stock pairs", async () => {
  const p = await getProduct(slug);
  const options = (requested) => productOptions(p.variants, p.sizeChart.rows, requested);
  assert.deepEqual(options().sizes, ["S", "M", "L"]);
  assert.equal(options().variant.id, sku);
  assert.equal(options({ color: "trang" }).variant.id, "ao-thun~M~trang");
  assert.equal(options({ size: "S", color: "den" }).variant, undefined);
  assert.equal(options({ size: "L", color: "den" }).variant.stock, 0);
  assert.equal(options({ size: "L", color: "trang" }).variant, undefined);
  assert.equal(options({ size: "M", color: "xanh" }).variant, undefined);
});

test("FR-06 · duplicate confirmations add exactly the chosen SKU once and leave stock unchanged", async () => {
  const { revision } = await getCartRevision("khach");
  const results = await Promise.all([1, 2].map(() => addProductToCart("khach", slug, sku, revision, 2)));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => r.code === "CART_CHANGED").length, 1);
  const line = await db.doc("users/khach/cart/" + sku).get();
  assert.deepEqual([line.get("variantId"), line.get("productId"), line.get("quantity"), line.get("priceSeenVnd")], [sku, slug, 1, 200000]);
  assert.equal((await db.doc("variants/" + sku).get()).get("stock"), 2);
  assert.equal((await getCartRevision("khach")).revision, revision + 1);
});

test("FR-06 · confirms current publication, SKU stock and customer status before recording a selection", async () => {
  const { revision } = await getCartRevision("khach");
  assert.equal((await addProductToCart("khach", "ao-an", sku, revision, 2)).code, "UNAVAILABLE");
  assert.equal((await addProductToCart("khach", slug, "ao-thun~L~den", revision, 1)).code, "UNAVAILABLE");
  assert.equal((await addProductToCart("khach", slug, "ao-thun~L~trang", revision, 1)).code, "UNAVAILABLE");
  assert.equal((await addProductToCart("khach", slug, "ao-thun~S~xanh", revision, 1)).code, "UNAVAILABLE");
  assert.equal((await addProductToCart("khoa", slug, sku, 0, 2)).ok, false);
  assert.equal((await getCartRevision("khong-co-ho-so")).ok, false);
  const white = "ao-thun~M~trang";
  assert.equal((await getProduct(slug)).variants.find((v) => v.id === white).stock, 2);
  await db.doc("variants/" + white).update({ stock: 1 });
  assert.equal((await addProductToCart("khach", slug, white, revision, 2)).code, "STOCK_CHANGED");
  await db.doc("variants/" + white).update({ stock: 0 });
  assert.equal((await addProductToCart("khach", slug, white, revision, 1)).code, "UNAVAILABLE");
  assert.equal((await db.doc("users/khach/cart/" + white).get()).exists, false);
  assert.equal((await getCartRevision("khach")).revision, revision);
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { catalogDb } from "../../src/lib/server/firebase-admin.js";
import { getCategories, getLatestProducts, getListing, getProduct } from "../../src/lib/server/catalog/index.js";

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("Các kiểm thử danh mục yêu cầu Firestore Emulator trên localhost.");
}
process.env.FIREBASE_PROJECT_ID = "demo-clothy-" + randomUUID().slice(0, 8);
const db = catalogDb();
const itemId = (n) => "mau-" + String(n).padStart(2, "0");

before(async () => {
  const batch = db.batch();
  const put = (collection, id, fields) => batch.set(db.collection(collection).doc(id), fields);
  for (const [slug, name, active] of [["ao", "Áo", true], ["quan", "Quần", true], ["an", "Ẩn", false]]) {
    put("categories", slug, { name, active });
  }
  put("brands", "a", { name: "Thương hiệu A", active: true });
  put("brands", "b", { name: "Thương hiệu B", active: false });
  put("sizeCharts", "a~ao", { brandId: "a", categoryId: "ao" });
  function addProduct(id, day, fields = {}, sku = {}) {
    put("products", id, {
      name: id, nameKey: id, priceVnd: 200000, brandId: "a", categoryId: "ao", sizeChartId: "a~ao",
      images: [{ file: "ao-thun-co-tron-v1.jpg", alt: "Ảnh thứ nhất" }, { file: "anh-2.jpg", alt: "Ảnh thứ hai" }],
      status: "ACTIVE", publishedAt: Timestamp.fromMillis(day * 86400000), ...fields,
    });
    put("variants", id + "~M~den", { productId: id, size: "M", colorCode: "den", colorName: "Đen", active: true, stock: 2, ...sku });
  }
  for (let day = 1; day <= 11; day++) addProduct(itemId(day), day, {}, { stock: day === 11 ? 0 : 2 });
  put("variants", itemId(11) + "~L~den", { productId: itemId(11), active: false, stock: 99 });
  for (let day = 12; day <= 35; day++) addProduct(itemId(day), day, { status: day % 2 ? "DRAFT" : "HIDDEN" });
  addProduct("danh-muc-an", 36, { categoryId: "an" });
  addProduct("thuong-hieu-an", 37, { brandId: "b" });
  addProduct("thieu-bang-size", 38, { sizeChartId: "missing" });
  addProduct("sku-an", 39, {}, { active: false });
  await batch.commit();
});
after(() => db.terminate());

test("FR-01 · fills all eight places after skipping newer unpublished products across batches", async () => {
  assert.deepEqual((await getLatestProducts()).map((p) => p.id), [11, 10, 9, 8, 7, 6, 5, 4].map(itemId));
  assert.deepEqual((await getCategories()).map((c) => c.id), ["ao", "quan"]);
});

test("FR-02 · lists only eligible products in the requested category, including an empty category", async () => {
  const products = await getListing("ao");
  assert.deepEqual(products.map((p) => p.id), Array.from({ length: 11 }, (_, i) => itemId(i + 1)));
  assert.deepEqual(await getListing("quan"), []);
  assert.deepEqual(await getListing("an"), []);
});

test("FR-02 · the card and its public detail share the first image, VND price and active-SKU stock", async () => {
  const products = await getListing("ao");
  const sold = products.find((p) => p.id === itemId(11));
  assert.equal(sold.soldOut, true);
  assert.equal(products[0].soldOut, false);
  assert.equal(sold.priceVnd, 200000);
  assert.deepEqual(sold.image, { file: "ao-thun-co-tron-v1.jpg", alt: "Ảnh thứ nhất" });
  const { images, sizeChart, ...detail } = await getProduct(sold.id);
  assert.deepEqual(detail, sold);
  assert.deepEqual(images, [sold.image, { file: "anh-2.jpg", alt: "Ảnh thứ hai" }]);
  assert.deepEqual(sizeChart.rows, []);
  assert.equal(await getProduct("sku-an"), null);
  assert.equal(await getProduct(itemId(12)), null);
  assert.equal(await getProduct("khong-ton-tai"), null);
});

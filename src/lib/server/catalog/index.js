import "server-only";
import { cache } from "react";
import { FieldPath } from "firebase-admin/firestore";
import { searchKey, SIZES } from "../../catalog-query.mjs";
import { catalogDb } from "../firebase-admin.js";

const HOME_LIMIT = 8;
export const PAGE_SIZE = 12;
const CANDIDATE_BATCH = 20;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const photoPattern = /^[\w-]+(?:[.][\w-]+)*\.(?:avif|webp|jpe?g|png)$/i;
export { searchKey };

export const getCategories = cache(async () => {
  const snap = await catalogDb().collection("categories").where("active", "==", true).select("name").get();
  return snap.docs.filter((doc) => slugPattern.test(doc.id) && doc.get("name"))
    .map((doc) => ({ id: doc.id, name: doc.get("name") }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
});

const getReferences = cache(async () => {
  const db = catalogDb();
  const [categories, brands, charts] = await Promise.all([
    getCategories(),
    db.collection("brands").where("active", "==", true).select("name").get(),
    db.collection("sizeCharts").select("brandId", "categoryId").get(),
  ]);
  return {
    categories: new Map(categories.map((category) => [category.id, category.name])),
    brands: new Map(brands.docs.map((doc) => [doc.id, doc.get("name")])),
    charts: new Map(charts.docs.map((doc) => [doc.id, doc.data()])),
  };
});

async function readVariants(ids) {
  const queries = [];
  for (let i = 0; i < ids.length; i += 10) {
    queries.push(catalogDb().collection("variants").where("productId", "in", ids.slice(i, i + 10))
      .where("active", "==", true).select("productId", "stock", "size", "colorCode", "colorName").get());
  }
  const byProduct = new Map();
  for (const snap of await Promise.all(queries)) {
    for (const doc of snap.docs) {
      const { productId, stock, size, colorCode, colorName } = doc.data();
      if (!byProduct.has(productId)) byProduct.set(productId, []);
      byProduct.get(productId).push({ stock, size, colorCode, colorName });
    }
  }
  return byProduct;
}

function publishedProduct(doc, refs) {
  const p = doc.data();
  if (p.status !== "ACTIVE" || !slugPattern.test(doc.id) || typeof p.name !== "string" || !p.name ||
      !p.publishedAt?.toMillis || p.publishedAt.toMillis() > Date.now() ||
      !Number.isSafeInteger(p.priceVnd) || p.priceVnd <= 0) return null;

  const category = refs.categories.get(p.categoryId);
  const brand = refs.brands.get(p.brandId);
  const chart = refs.charts.get(p.sizeChartId);
  if (!category || !brand || !chart || chart.categoryId !== p.categoryId || chart.brandId !== p.brandId) return null;

  const image = p.images?.[0];
  const file = image?.file ?? image?.fileName ?? image?.filename;
  if (typeof file !== "string" || !photoPattern.test(file)) return null;
  return {
    id: doc.id, name: p.name, nameKey: typeof p.nameKey === "string" ? p.nameKey : searchKey(p.name),
    categoryId: p.categoryId, category, brandId: p.brandId, brand,
    priceVnd: p.priceVnd, image: { file, alt: image.alt || p.name },
    description: p.description || "",
  };
}

async function withStock(docs, references) {
  if (!docs.length) return [];
  const refs = references ?? await getReferences();
  const products = docs.map((doc) => publishedProduct(doc, refs)).filter(Boolean);
  const variants = await readVariants(products.map((p) => p.id));
  return products.filter((p) => variants.has(p.id)).map((p) => {
    const items = variants.get(p.id);
    return { ...p, variants: items, soldOut: !items.some((v) => v.stock > 0) };
  });
}

async function collectLatest(query) {
  const result = [];
  let cursor;
  do {
    const batch = await (cursor ? query.startAfter(cursor) : query).get();
    const active = batch.docs.filter((doc) => doc.get("status") === "ACTIVE");
    result.push(...await withStock(active));
    if (batch.size < HOME_LIMIT) break;
    cursor = batch.docs.at(-1);
  } while (result.length < HOME_LIMIT);
  return result.slice(0, HOME_LIMIT);
}

export async function getLatestProducts() {
  const products = catalogDb().collection("products");
  const latest = (query) => query.orderBy("publishedAt", "desc").limit(HOME_LIMIT);
  try {
    return await collectLatest(latest(products.where("status", "==", "ACTIVE")));
  } catch (error) {
    // A new database can serve the same results using its timestamp index
    // while the composite index is being provisioned.
    if (error.code !== 9 || !/index/i.test(error.message)) throw error;
    return collectLatest(latest(products));
  }
}

export async function getListing(categoryId) {
  let query = catalogDb().collection("products").where("status", "==", "ACTIVE");
  if (categoryId) query = query.where("categoryId", "==", categoryId);
  const snap = await query.get();
  const products = await withStock(snap.docs);
  return products.sort((a, b) => a.nameKey.localeCompare(b.nameKey, "vi") || a.id.localeCompare(b.id, "en"));
}

async function* candidateBatches(filters, refs) {
  const prefix = searchKey(filters.q || "");
  let query = catalogDb().collection("products").where("status", "==", "ACTIVE");
  if (filters.category) query = query.where("categoryId", "==", filters.category);
  if (filters.brand) query = query.where("brandId", "==", filters.brand);
  query = query.orderBy("nameKey").orderBy(FieldPath.documentId()).limit(CANDIDATE_BATCH);
  let next = prefix ? query.startAt(prefix) : query;
  while (true) {
    const batch = await next.get();
    const end = prefix ? batch.docs.findIndex((doc) => {
      const key = doc.get("nameKey");
      return typeof key !== "string" || !key.startsWith(prefix);
    }) : -1;
    const docs = end < 0 ? batch.docs : batch.docs.slice(0, end);
    yield await withStock(docs, refs);
    if (end >= 0 || batch.size < CANDIDATE_BATCH) return;
    next = query.startAfter(batch.docs.at(-1));
  }
}

export function matchesVariant(variant, { size, color }) {
  return variant.stock > 0 && (!size || variant.size === size) && (!color || variant.colorCode === color);
}

// The browser needs the exact count and available choices. The public API can
// stop after finding the first matching product on the following page.
export async function searchCatalog(filters, page = 1, { withOptions = false } = {}) {
  const refs = await getReferences();
  const sizes = new Set();
  const colors = new Map();
  const items = [];
  const offset = (page - 1) * PAGE_SIZE;
  function collectOptions(product) {
    for (const variant of product.variants) {
      sizes.add(variant.size);
      colors.set(variant.colorCode, variant.colorName);
    }
  }
  let total = 0;
  for await (const batch of candidateBatches(filters, refs)) {
    for (const product of batch) {
      if (withOptions) collectOptions(product);
      if ((filters.size || filters.color) && !product.variants.some((v) => matchesVariant(v, filters))) continue;
      if (total >= offset && items.length < PAGE_SIZE) {
        const { id, name, image, priceVnd, brandId, brand, categoryId, category, soldOut } = product;
        items.push({ id, name, image, priceVnd, brandId, brand, categoryId, category, soldOut });
      }
      total++;
      if (!withOptions && total > offset + PAGE_SIZE) {
        return { items, page, pageSize: PAGE_SIZE, hasNext: true };
      }
    }
  }
  const result = { items, page, pageSize: PAGE_SIZE, hasNext: total > offset + PAGE_SIZE };
  if (withOptions) {
    // Keep the choices in the empty-results view usable when the prefix or brand
    // matched no published product from which to derive size and color labels.
    if (!colors.size && (filters.q || filters.brand)) {
      for await (const batch of candidateBatches({ category: filters.category }, refs)) {
        for (const product of batch) collectOptions(product);
      }
    }
    const byLabel = (a, b) => a[1].localeCompare(b[1], "vi");
    result.total = total;
    result.options = {
      category: Array.from(refs.categories),
      brand: Array.from(refs.brands).sort(byLabel),
      size: SIZES.filter((size) => sizes.has(size)).map((size) => [size, size]),
      color: Array.from(colors).sort(byLabel),
    };
  }
  return result;
}

export async function getProduct(slug) {
  if (!slugPattern.test(slug)) return null;
  const doc = await catalogDb().collection("products").doc(slug).get();
  if (!doc.exists) return null;
  const [product] = await withStock([doc]);
  return product ?? null;
}

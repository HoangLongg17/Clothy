import assert from "node:assert/strict";
import { test } from "node:test";
import { productMetadata } from "../../src/lib/server/product-metadata.mjs";

const product = { id: "ao-do", name: "Áo đỏ", brand: "Thương hiệu A", description: "Áo cổ tròn." };

test("FR-08 · missing and oversized descriptions produce a readable 50–160 character summary", () => {
  const fallback = productMetadata(product, {}).description;
  assert.match(fallback, /Áo đỏ/);
  assert.match(fallback, /Thương hiệu A/);
  assert.ok([...fallback].length >= 50 && [...fallback].length <= 160);
  const long = productMetadata({ ...product, metaDescription: "Vải mềm và nhẹ. ".repeat(20) }, {}).description;
  assert.ok([...long].length <= 160);
  assert.ok(long.endsWith("…"));
});

test("FR-08 · canonical uses the configured store or production alias and ignores preview aliases", () => {
  const env = { SITE_ORIGIN: "http://localhost:3000", VERCEL_PROJECT_PRODUCTION_URL: "clothy.example",
    VERCEL_URL: "preview.example", VERCEL: "1" };
  assert.equal(productMetadata(product, env).alternates.canonical, "https://clothy.example/san-pham/ao-do");
  assert.equal(productMetadata(product, { ...env, SITE_ORIGIN: "https://shop.example/" }).alternates.canonical,
    "https://shop.example/san-pham/ao-do");
  assert.equal(productMetadata(product, { PORT: "3102" }).alternates.canonical, "http://localhost:3102/san-pham/ao-do");
  assert.equal(productMetadata(product, { VERCEL: "1", VERCEL_URL: "preview.example" }).alternates, undefined);
});

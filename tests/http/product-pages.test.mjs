import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

if (!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("Kiểm thử trang sản phẩm cần Firestore Emulator cục bộ.");
}
const projectId = "demo-clothy-" + randomUUID().slice(0, 8);
const db = getFirestore(initializeApp({ projectId }));
const slug = "ao-thun-co-tron";
const path = "/san-pham/" + slug;
const product = db.collection("products").doc(slug);
let web, origin;

before(async () => {
  const env = { ...process.env, FIREBASE_PROJECT_ID: projectId, NEXT_TELEMETRY_DISABLED: "1",
    SITE_ORIGIN: "http://localhost:3000", VERCEL_PROJECT_PRODUCTION_URL: "clothy.example",
    VERCEL_URL: "preview-clothy.example", VERCEL_ENV: "preview" };
  await promisify(execFile)(process.execPath, ["scripts/seed-catalog.mjs"], { env, windowsHide: true });
  web = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  for await (const line of createInterface({ input: web.stdout })) {
    const match = line.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (match) { origin = match[0]; break; }
  }
  assert.ok(origin, "Cần chạy npm run build trước khi kiểm tra HTML.");
}, { timeout: 30000 });

after(async () => {
  web?.kill();
  await db.terminate();
});

async function page(url, agent = "Mozilla/5.0") {
  const response = await fetch(origin + url, { headers: { "User-Agent": agent }, signal: AbortSignal.timeout(20000) });
  const html = await response.text();
  return { status: response.status, html, head: html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] || "" };
}

test("FR-07 · browsing retains a sold-out product, SKU filters exclude it and restocking makes it buyable again", async () => {
  const skus = await db.collection("variants").where("productId", "==", slug).get();
  const batch = db.batch();
  for (const doc of skus.docs) batch.update(doc.ref, { stock: 0 });
  batch.set(db.collection("variants").doc(slug + "~S~nau"), {
    productId: slug, size: "S", colorCode: "nau", colorName: "Nâu", active: false, stock: 8,
  });
  await batch.commit();
  for (const query of ["category=ao", "q=ao+th", "brand=thuong-hieu-a", "q=ao+th&brand=thuong-hieu-a"]) {
    const res = await fetch(origin + "/api/products?" + query);
    assert.equal(res.status, 200);
    const { items } = await res.json();
    assert.equal(items.find((p) => p.id === slug)?.soldOut, true, query);
  }
  for (const query of ["size=M", "color=den", "size=M&color=den", "color=nau"]) {
    const { items } = await (await fetch(origin + "/api/products?q=ao+th&" + query)).json();
    assert.ok(!items.some((p) => p.id === slug), query);
  }
  const listing = await page("/tim-kiem?q=ao+th");
  assert.match(listing.html, /<span class="sold-badge">Hết hàng<\/span>/);
  const sold = await page(path + "?size=M&color=den");
  assert.equal(sold.status, 200);
  assert.match(sold.html, /<button\b(?=[^>]*add-product)(?=[^>]*\bdisabled)[^>]*>Hết hàng<\/button>/);

  await db.collection("variants").doc(slug + "~M~den").update({ stock: 1 });
  const { items } = await (await fetch(origin + "/api/products?q=ao+th&size=M&color=den")).json();
  assert.deepEqual(items.map((p) => [p.id, p.soldOut]), [[slug, false]]);
  const restocked = await page(path + "?size=M&color=den");
  assert.match(restocked.html, /<button\b(?=[^>]*add-product)(?![^>]*\bdisabled)[^>]*>Thêm vào giỏ/);
});

test("FR-08 · initial HTML contains fresh product SEO and a single production canonical for every variation", async () => {
  const description = (await product.get()).get("metaDescription");
  for (const agent of ["Mozilla/5.0", "Googlebot", "facebookexternalhit/1.1"]) {
    const detail = await page(path + "?size=M&color=den&utm_source=test", agent);
    assert.equal(detail.status, 200);
    assert.ok(detail.head.includes("<title>Áo thun cổ tròn · CLOTHY</title>"));
    assert.ok(detail.head.includes(`<meta name="description" content="${description}"`));
    assert.equal(detail.head.match(/<link\b[^>]*rel="canonical"[^>]*>/g)?.length, 1);
    assert.ok(detail.head.includes(`rel="canonical" href="https://clothy.example${path}"`));
  }
  const edited = "Áo thun cổ tròn của CLOTHY với bảng kích cỡ và hình ảnh mới cập nhật.";
  await product.update({ metaDescription: edited });
  assert.ok((await page(path)).head.includes(`name="description" content="${edited}"`));
});

test("FR-08 · a previously visible product returns a real 404 after being hidden", async () => {
  const jacket = "/san-pham/ao-khoac-nhe";
  assert.equal((await page(jacket)).status, 200);
  await db.doc("products/ao-khoac-nhe").update({ status: "HIDDEN" });
  for (const url of [jacket, "/san-pham/khong-ton-tai"]) {
    for (const agent of ["Mozilla/5.0", "Googlebot"]) {
      const missing = await page(url, agent);
      assert.equal(missing.status, 404);
      assert.match(missing.head, /name="robots" content="noindex"/);
      assert.doesNotMatch(missing.head, /rel="canonical"|Áo khoác nhẹ/);
    }
  }
});

test("FR-09 · the measurement form uses the selected product's Firestore chart, unit and instructions", async () => {
  const shirtChart = db.doc("sizeCharts/thuong-hieu-b~ao");
  await shirtChart.update({ instruction: "Đo theo hướng dẫn riêng của áo sơ mi.",
    rows: [{ size: "L", minCm: 97.5, maxCm: 103 }, { size: "M", minCm: 91.5, maxCm: 97.5 }] });
  for (const [slug, label, guide, interval] of [
    ["ao-thun-co-tron", "Vòng ngực", "phần đầy nhất của ngực", "90 đến dưới 96"],
    ["ao-so-mi-xanh", "Vòng ngực", "hướng dẫn riêng của áo sơ mi", "91,5 đến dưới 97,5"],
    ["quan-suong-nau", "Vòng eo", "phần nhỏ nhất của eo", "70 đến dưới 76"],
  ]) {
    const response = await page("/san-pham/" + slug + "?tu-van=size");
    assert.equal(response.status, 200);
    const main = response.html.split("</main>")[0].replaceAll("<!-- -->", "");
    assert.ok(main.includes(label + " (cm)</label>"), slug);
    assert.ok(main.includes(guide), slug);
    assert.ok(main.includes(interval), slug);
    assert.match(main, /inputMode="decimal"/i);
  }
  assert.equal((await page("/san-pham/khong-ton-tai?tu-van=size")).status, 404);
});

async function advise(productId, measurementCm, colorCode) {
  const response = await fetch(origin + "/api/size-advice", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, measurementCm, colorCode }), signal: AbortSignal.timeout(10000),
  });
  assert.match(response.headers.get("cache-control"), /no-store/);
  return { status: response.status, body: await response.json() };
}

test("FR-10 · public advice includes the size, applicable range and reason from the product's chart", async () => {
  const expected = [[92, "M"], ["95,5", "M"], ["95.5", "M"], [96, "L"], [102, "L"]];
  for (const [cm, size] of expected) {
    const { status, body } = await advise(slug, cm, "den");
    assert.equal(status, 200);
    assert.equal(body.status, "MATCH");
    assert.equal(body.size, size);
    assert.deepEqual(body.range, size === "M" ? { minCm: 90, maxCm: 96, maxInclusive: false } :
      { minCm: 96, maxCm: 102, maxInclusive: true });
    assert.match(body.reason, size === "M" ? /thuộc khoảng 90 đến dưới 96 cm/ : /thuộc khoảng 96 đến 102 cm/);
  }
  const pants = await advise("quan-suong-nau", "72,5");
  assert.equal(pants.body.size, "M");
  assert.match(pants.body.reason, /72,5 cm thuộc khoảng 70 đến dưới 76 cm/);
  assert.equal(pants.body.sizeChart.measureType, "WAIST");
});

test("FR-11 · valid measurements outside the chart or in a gap have a different result from malformed input", async () => {
  const chart = db.doc("sizeCharts/thuong-hieu-b~ao");
  await chart.update({ rows: [{ size: "L", minCm: 98, maxCm: 102 }, { size: "M", minCm: 90, maxCm: 96 }] });
  for (const cm of [40, 96, "97,5", 103, 200]) {
    const { status, body } = await advise("ao-so-mi-xanh", cm);
    assert.equal(status, 200);
    assert.equal(body.status, "NO_MATCH");
    assert.equal(body.size, null);
    assert.match(body.reason, /xem lại cách đo/i);
  }
  for (const cm of ["", "chữ", 39, 200.1, "95,50", "1e2", null, ["92"]]) {
    const { status, body } = await advise(slug, cm);
    assert.equal(status, 400);
    assert.equal(body.error.field, "measurementCm");
    assert.ok(body.requestId);
  }
  await db.doc("products/mau-an-tu-van").set({ status: "HIDDEN" });
  for (const id of ["mau-an-tu-van", "khong-ton-tai"]) assert.equal((await advise(id, 92)).status, 404);
  assert.equal((await advise("../mau", 92)).body.error.field, "productId");
  assert.equal((await advise(slug, 92, ["den"])).body.error.field, "colorCode");
  assert.equal((await fetch(origin + "/api/size-advice")).status, 405);
});

test("FR-11 · stock changes affect only the offered colors of the fitting size on the next request", async () => {
  const black = db.doc("variants/" + slug + "~M~den");
  const white = db.doc("variants/" + slug + "~M~trang");
  const batch = db.batch();
  batch.update(black, { stock: 0 });
  batch.update(white, { stock: 2 });
  batch.update(db.doc("variants/" + slug + "~L~den"), { stock: 7 });
  batch.set(db.doc("variants/" + slug + "~M~xanh"), {
    productId: slug, size: "M", colorCode: "xanh", colorName: "Xanh", active: false, stock: 6,
  });
  await batch.commit();

  const before = (await white.get()).updateTime;
  const { body } = await advise(slug, 92, "den");
  assert.equal(body.size, "M");
  assert.deepEqual(body.selectedColor, { colorCode: "den", colorName: "Đen", stock: 0 });
  assert.deepEqual(body.availableColors, [{ colorCode: "trang", colorName: "Trắng", stock: 2 }]);
  const unspecified = (await advise(slug, 92)).body;
  assert.equal(unspecified.selectedColor, null);
  assert.deepEqual(unspecified.availableColors, body.availableColors);
  assert.ok((await white.get()).updateTime.isEqual(before));

  await white.update({ stock: 0 });
  const sold = (await advise(slug, 92, "den")).body;
  assert.equal(sold.size, "M");
  assert.deepEqual(sold.availableColors, []);
  await black.update({ stock: 1 });
  const restocked = (await advise(slug, 92, "den")).body;
  assert.equal(restocked.selectedColor.stock, 1);
  assert.deepEqual(restocked.availableColors, [restocked.selectedColor]);
});

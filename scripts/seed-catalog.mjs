import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

// Never send these sample writes to the live store.
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("Để nạp mẫu, đặt FIRESTORE_EMULATOR_HOST thành địa chỉ Emulator cục bộ.");
}
const projectId = process.env.FIREBASE_PROJECT_ID || "demo-clothy";
const db = getFirestore(initializeApp({ projectId }));
const batch = db.batch();
const updatedAt = Timestamp.fromDate(new Date("2026-01-01T00:00:00Z"));
function save(collection, id, data) {
  batch.set(db.collection(collection).doc(id), { ...data, updatedAt });
}

for (const [id, name, measureType] of [["ao", "Áo", "CHEST"], ["quan", "Quần", "WAIST"]]) {
  save("categories", id, { name, measureType, active: true });
}
for (const [id, name] of [["thuong-hieu-a", "Thương hiệu A"], ["thuong-hieu-b", "Thương hiệu B"]]) {
  save("brands", id, { name, active: true });
}
const samples = [
  {
    id: "ao-thun-co-tron", name: "Áo thun cổ tròn", nameKey: "ao thun co tron", categoryId: "ao", brandId: "thuong-hieu-a",
    priceVnd: 200000, alt: "Áo thun đen cổ tròn", description: "Dáng áo suông, cổ tròn và tay ngắn. Gam màu đen dễ phối cùng sơ mi hoặc quần suông.",
    variants: [["M", "den", "Đen", 2], ["M", "trang", "Trắng", 2], ["L", "den", "Đen", 1]],
  },
  {
    id: "ao-khoac-nhe", name: "Áo khoác nhẹ", nameKey: "ao khoac nhe", categoryId: "ao", brandId: "thuong-hieu-a",
    priceVnd: 480000, alt: "Áo khoác nhẹ màu kem", description: "Áo khoác nhẹ dáng rộng, phù hợp để khoác ngoài áo thun.",
    variants: [["M", "trang", "Trắng", 3], ["L", "den", "Đen", 1]],
  },
  {
    id: "quan-suong-nau", name: "Quần suông nâu", nameKey: "quan suong nau", categoryId: "quan", brandId: "thuong-hieu-b",
    priceVnd: 350000, alt: "Quần suông màu nâu", description: "Quần ống suông màu nâu, phom thẳng thoải mái.",
    variants: [["M", "nau", "Nâu", 2]],
  },
  {
    id: "ao-so-mi-xanh", name: "Áo sơ mi xanh", nameKey: "ao so mi xanh", categoryId: "ao", brandId: "thuong-hieu-b",
    priceVnd: 320000, alt: "Áo sơ mi dài tay màu xanh", description: "Sơ mi xanh cổ bẻ, tay dài, dễ phối cùng quần suông.",
    variants: [["S", "xanh", "Xanh", 0]],
  },
];
for (const [i, sample] of samples.entries()) {
  const { id, alt, variants, ...product } = sample;
  const sizeChartId = product.brandId + "~" + product.categoryId;
  const isTop = product.categoryId === "ao";
  const bounds = isTop ? [84, 90, 96, 102] : [64, 70, 76, 82];
  save("sizeCharts", sizeChartId, {
    brandId: product.brandId, categoryId: product.categoryId, measureType: isTop ? "CHEST" : "WAIST",
    instruction: isTop ? "Đo vòng ngực ở vị trí rộng nhất." : "Đo vòng eo ở vị trí nhỏ nhất.",
    rows: ["S", "M", "L"].map((size, n) => ({ size, minCm: bounds[n], maxCm: bounds[n + 1] })),
  });
  save("products", id, {
    ...product, sizeChartId, status: "ACTIVE", images: [{ file: id + "-v1.jpg", alt }],
    publishedAt: Timestamp.fromDate(new Date(Date.UTC(2026, 0, 4 - i))),
  });
  for (const [size, colorCode, colorName, stock] of variants) {
    save("variants", [id, size, colorCode].join("~"), { productId: id, size, colorCode, colorName, stock, active: true });
  }
}
await batch.commit();
console.log("Đã nạp 2 danh mục và 4 sản phẩm vào Firestore Emulator (" + projectId + ").");
await db.terminate();

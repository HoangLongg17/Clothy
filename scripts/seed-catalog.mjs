import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { searchKey } from "../src/lib/catalog-query.mjs";
import { measurements } from "../src/lib/size-chart.mjs";

const [mode, target] = process.argv.slice(2);
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const paginationDemo = mode === "--pagination-demo" && !target;
const live = mode === "--init-project" && target && target === process.env.FIREBASE_PROJECT_ID && !emulator;
if (!live && ((mode && !paginationDemo) || !/^(127\.0\.0\.1|localhost):\d+$/.test(emulator || ""))) {
  throw new Error("Chọn Emulator cục bộ hoặc dùng --init-project với đúng FIREBASE_PROJECT_ID để khởi tạo cửa hàng.");
}
const projectId = live ? target : process.env.FIREBASE_PROJECT_ID || "demo-clothy";
const db = getFirestore(initializeApp({ projectId }));
const documents = new Map();
const updatedAt = Timestamp.fromDate(new Date("2026-01-01T00:00:00Z"));
function save(collection, id, data) {
  documents.set(collection + "/" + id, { ...data, updatedAt });
}

for (const [id, name, measureType] of [["ao", "Áo", "CHEST"], ["quan", "Quần", "WAIST"]]) {
  save("categories", id, { name, measureType, active: true });
}
for (const [id, name] of [["thuong-hieu-a", "Thương hiệu A"], ["thuong-hieu-b", "Thương hiệu B"]]) {
  save("brands", id, { name, active: true });
}
const samples = [
  {
    id: "ao-thun-co-tron", name: "Áo thun cổ tròn", categoryId: "ao", brandId: "thuong-hieu-a",
    metaDescription: "Áo thun cổ tròn của Thương hiệu A có dáng suông, tay ngắn. Xem ảnh, bảng size và các lựa chọn màu đen, trắng của mẫu áo tại CLOTHY.",
    priceVnd: 200000, alt: "Áo thun đen cổ tròn", description: "Dáng áo suông, cổ tròn và tay ngắn. Gam màu đen dễ phối cùng sơ mi hoặc quần suông.",
    variants: [["M", "den", "Đen", 2], ["M", "trang", "Trắng", 2], ["L", "den", "Đen", 1]],
  },
  {
    id: "ao-khoac-nhe", name: "Áo khoác nhẹ", categoryId: "ao", brandId: "thuong-hieu-a",
    metaDescription: "Áo khoác nhẹ dáng rộng của Thương hiệu A, dễ khoác ngoài áo thun. Xem ảnh sản phẩm, giá và bảng kích cỡ của mẫu áo tại CLOTHY.",
    priceVnd: 480000, alt: "Áo khoác nhẹ màu kem", description: "Áo khoác nhẹ dáng rộng, phù hợp để khoác ngoài áo thun.",
    variants: [["M", "trang", "Trắng", 3], ["L", "den", "Đen", 1]],
  },
  {
    id: "quan-suong-nau", name: "Quần suông nâu", categoryId: "quan", brandId: "thuong-hieu-b",
    metaDescription: "Quần suông nâu của Thương hiệu B có phom thẳng, ống suông. Xem ảnh, giá và đối chiếu vòng eo với bảng size của mẫu quần tại CLOTHY.",
    priceVnd: 350000, alt: "Quần suông màu nâu", description: "Quần ống suông màu nâu, phom thẳng thoải mái.",
    variants: [["M", "nau", "Nâu", 2]],
  },
  {
    id: "ao-so-mi-xanh", name: "Áo sơ mi xanh", categoryId: "ao", brandId: "thuong-hieu-b",
    metaDescription: "Áo sơ mi xanh cổ bẻ, tay dài của Thương hiệu B, dễ phối cùng quần suông. Xem ảnh, giá và bảng kích cỡ của mẫu áo tại CLOTHY.",
    priceVnd: 320000, alt: "Áo sơ mi dài tay màu xanh", description: "Sơ mi xanh cổ bẻ, tay dài, dễ phối cùng quần suông.",
    variants: [["S", "xanh", "Xanh", 0]],
  },
];
for (const [i, sample] of samples.entries()) {
  const { id, alt, variants, ...product } = sample;
  const sizeChartId = product.brandId + "~" + product.categoryId;
  const isTop = product.categoryId === "ao";
  const measureType = isTop ? "CHEST" : "WAIST";
  const bounds = isTop ? [84, 90, 96, 102] : [64, 70, 76, 82];
  save("sizeCharts", sizeChartId, {
    brandId: product.brandId, categoryId: product.categoryId, measureType,
    instruction: measurements[measureType].instruction,
    rows: ["S", "M", "L"].map((size, n) => ({ size, minCm: bounds[n], maxCm: bounds[n + 1] })),
  });
  save("products", id, {
    ...product, nameKey: searchKey(product.name), sizeChartId, status: "ACTIVE", images: [{ file: id + "-v1.jpg", alt }],
    publishedAt: Timestamp.fromDate(new Date(Date.UTC(2026, 0, 4 - i))),
  });
  for (const [size, colorCode, colorName, stock] of variants) {
    save("variants", [id, size, colorCode].join("~"), { productId: id, size, colorCode, colorName, stock, active: true });
  }
}
if (paginationDemo) {
  const template = documents.get("products/ao-thun-co-tron");
  for (let i = 1; i <= 22; i++) {
    const number = String(i).padStart(2, "0");
    const id = "mau-phan-trang-" + number;
    const name = "Mẫu phân trang " + number;
    save("products", id, { ...template, name, nameKey: searchKey(name),
      metaDescription: `${name} trong bộ dữ liệu thử của CLOTHY. Xem hình ảnh, giá bán và bảng kích cỡ của mẫu áo.` });
    const colorCode = i === 22 ? "den" : "trang";
    save("variants", [id, "M", colorCode].join("~"), {
      productId: id, size: "M", colorCode, colorName: colorCode === "den" ? "Đen" : "Trắng", stock: 2, active: true,
    });
  }
}
try {
  const refs = Array.from(documents.keys(), (path) => db.doc(path));
  if (live) {
    await db.runTransaction(async (transaction) => {
      const snapshots = await transaction.getAll(...refs);
      if (snapshots.every((doc) => doc.exists)) return;
      if (snapshots.some((doc) => doc.exists)) {
        throw new Error("Một phần bộ mẫu đã tồn tại. Hãy đối chiếu dữ liệu trước khi khởi tạo.");
      }
      for (const ref of refs) transaction.create(ref, documents.get(ref.path));
    });
  } else {
    const batch = db.batch();
    for (const ref of refs) batch.set(ref, documents.get(ref.path));
    await batch.commit();
  }
  console.log(`Bộ mẫu 2 danh mục và ${paginationDemo ? 26 : 4} sản phẩm đã sẵn sàng trong ${projectId}.`);
} finally {
  await db.terminate();
}
save("coupons", "LOP10", {
  type: "PERCENT",
  value: 10,
  minSubtotal: 300000,
  maxDiscount: 50000,
  startsAt: Timestamp.fromDate(new Date("2026-01-01T00:00:00Z")),
  endsAt: Timestamp.fromDate(new Date("2027-01-01T00:00:00Z")),
  maxUses: 3,
  usedCount: 0,
  active: true,
  revision: 1,
});
save("coupons", "BAN30", {
  type: "FIXED",
  value: 30000,
  minSubtotal: 100000,
  maxDiscount: null,
  startsAt: null,
  endsAt: null,
  maxUses: null,
  usedCount: 0,
  active: true,
  revision: 1,
});
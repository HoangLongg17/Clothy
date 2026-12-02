import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { invalid, plainFields, Problem, textField } from "../account-fields.mjs";
import { docId, oneOf, productPhotos, slug } from "../merchandise-fields.mjs";
import { searchKey, SIZES } from "../catalog-query.mjs";

const stamp = () => ({ updatedAt: FieldValue.serverTimestamp(), revision: FieldValue.increment(1) });
export const notFound = () => new Problem(404, "NOT_FOUND", "Không tìm thấy dữ liệu.");
const conflict = (message, field) => new Problem(409, "STATE_CONFLICT", message, field);
const unsellable = (field, message) => new Problem(422, "PUBLISH_INVALID", message, field);
export function revision(snapshot, expected) {
  if (!snapshot.exists) throw notFound();
  if (!Number.isSafeInteger(expected) || expected < 0) invalid("expectedRevision", "Thiếu phiên bản dữ liệu hợp lệ.");
  if ((snapshot.get("revision") ?? 0) !== expected) throw conflict("Dữ liệu đã thay đổi. Tải lại trước khi lưu.");
}
function writable(snapshot, creating, expected) {
  if (!creating) return revision(snapshot, expected);
  if (snapshot.exists) throw conflict("Mã đã tồn tại. Hãy chọn mã khác.", "id");
}
function bool(value, field) {
  if (typeof value !== "boolean") invalid(field, "Trạng thái không hợp lệ.");
  return value;
}
const fieldsFor = {
  categories: ["name", "measureType", "active"], brands: ["name", "active"],
  products: ["name", "brandId", "categoryId", "sizeChartId", "description", "metaDescription", "priceVnd", "status", "images"],
  variants: ["productId", "size", "colorCode", "colorName", "stock", "active"],
  "size-charts": ["brandId", "categoryId", "measureType", "instruction", "rows"],
};
export function resourceCollection(db, kind) {
  if (!Object.hasOwn(fieldsFor, kind)) throw notFound();
  return db.collection(kind === "size-charts" ? "sizeCharts" : kind);
}
export function resourceView(kind, doc) {
  if (!doc.exists) throw notFound();
  const data = doc.data();
  const fields = Object.fromEntries(fieldsFor[kind].filter((key) => data[key] !== undefined).map((key) => [key, data[key]]));
  if (kind === "products") fields.images = (data.images || []).map((i) => ({ file: i.file ?? i.fileName ?? i.filename ?? "", alt: i.alt ?? "" }));
  return { id: doc.id, revision: data.revision || 0, ...fields };
}
export async function listResources(ctx, kind, productId) {
  let query = resourceCollection(ctx.db, kind);
  if (kind === "variants" && productId) query = query.where("productId", "==", slug(productId, "productId"));
  const snap = await ctx.tx.get(query);
  return { items: snap.docs.map((doc) => resourceView(kind, doc)).sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, "vi")) };
}
export async function readResource(ctx, kind, id) {
  return resourceView(kind, await ctx.tx.get(resourceCollection(ctx.db, kind).doc(docId(id))));
}

async function saveReference({ db, tx }, kind, id, input) {
  const creating = !id;
  const category = kind === "categories";
  plainFields(input, [creating ? "id" : "expectedRevision", "name", "active", ...(category && creating ? ["measureType"] : [])]);
  const ref = db.collection(kind).doc(slug(id ?? input.id));
  const old = await tx.get(ref);
  writable(old, creating, input.expectedRevision);
  const data = { ...old.data() };
  if (creating || "name" in input) data.name = textField(input.name, "name", 1, 120, "Tên");
  data.active = "active" in input ? bool(input.active, "active") : (data.active ?? true);
  if (category && creating) data.measureType = oneOf(input.measureType, ["CHEST", "WAIST"], "measureType", "Loại số đo");
  if (!creating && !data.active && old.get("active")) {
    const field = category ? "categoryId" : "brandId";
    const used = await tx.get(db.collection("products").where(field, "==", ref.id).where("status", "==", "ACTIVE").limit(1));
    if (!used.empty) throw conflict("Còn sản phẩm đang công bố. Hãy ẩn hoặc chuyển sản phẩm trước.", "active");
  }
  tx.set(ref, { ...data, ...stamp() }, { merge: true });
  return { id: ref.id };
}

function checkImages(images) {
  if (!Array.isArray(images) || images.length > 5) invalid("images", "Chọn tối đa 5 ảnh mẫu.");
  return images.map((img) => {
    plainFields(img, ["file", "alt"]);
    if (!productPhotos.includes(img.file)) invalid("images", "Chọn ảnh từ bộ ảnh mẫu của cửa hàng.");
    return { file: img.file, alt: textField(img.alt, "images", 1, 250, "Mô tả ảnh") };
  });
}

function productFields(old, input, creating) {
  const data = { name: "", brandId: "", categoryId: "", description: "", metaDescription: "", priceVnd: null,
    images: [], status: "DRAFT", ...(old.exists ? resourceView("products", old) : {}) };
  delete data.id;
  delete data.revision;
  if (creating || "name" in input) data.name = textField(input.name, "name", 2, 120, "Tên sản phẩm");
  for (const [key, min, max, label] of [["description", 10, 3000, "Mô tả"], ["metaDescription", 50, 160, "Mô tả SEO"]]) {
    if (key in input) data[key] = input[key] === "" ? "" : textField(input[key], key, min, max, label);
  }
  if ("priceVnd" in input) {
    if (input.priceVnd !== null && (!Number.isSafeInteger(input.priceVnd) || input.priceVnd <= 0))
      invalid("priceVnd", "Giá bán là số nguyên VND lớn hơn 0.");
    data.priceVnd = input.priceVnd;
  }
  for (const key of ["brandId", "categoryId"])
    if (key in input) data[key] = input[key] === "" ? "" : slug(input[key], key);
  data.sizeChartId = data.brandId && data.categoryId ? data.brandId + "~" + data.categoryId : "";
  if ("sizeChartId" in input && input.sizeChartId !== data.sizeChartId)
    invalid("sizeChartId", "Bảng size phải thuộc đúng thương hiệu và danh mục.");
  if ("images" in input) data.images = checkImages(input.images);
  if (!creating && "status" in input) data.status = oneOf(input.status, ["ACTIVE", "HIDDEN", "DRAFT"], "status", "Trạng thái");
  data.nameKey = searchKey(data.name);
  return data;
}

function chartSizes(chart, product, category) {
  if (!chart || !category || chart.active === false || chart.brandId !== product.brandId ||
      chart.categoryId !== product.categoryId || chart.measureType !== category.measureType ||
      !["CHEST", "WAIST"].includes(chart.measureType) || !Array.isArray(chart.rows) || !chart.rows.length)
    throw unsellable("sizeChartId", "Thiếu bảng size phù hợp với thương hiệu, danh mục và loại số đo.");
  const sizes = new Set();
  let last = 40;
  for (const row of [...chart.rows].sort((a, b) => a.minCm - b.minCm)) {
    if (!SIZES.includes(row.size) || sizes.has(row.size) || !Number.isFinite(row.minCm) || !Number.isFinite(row.maxCm) ||
        row.minCm < last || row.minCm >= row.maxCm || row.maxCm > 200)
      throw unsellable("sizeChartId", "Bảng size có size trùng hoặc khoảng đo không hợp lệ.");
    last = row.maxCm;
    sizes.add(row.size);
  }
  return sizes;
}

function parentPaths(data) {
  return [["brands", data.brandId], ["categories", data.categoryId], ["sizeCharts", data.sizeChartId]]
    .filter(([, id]) => id).map(([kind, id]) => kind + "/" + docId(id));
}
async function saveProduct({ db, tx }, id, input) {
  const creating = !id;
  const keys = fieldsFor.products.filter((name) => name !== "status");
  plainFields(input, [creating ? "id" : "expectedRevision", ...keys, ...(!creating ? ["status"] : [])]);
  const ref = db.collection("products").doc(slug(id ?? input.id));
  const old = await tx.get(ref);
  writable(old, creating, input.expectedRevision);
  const data = productFields(old, input, creating);
  const oldData = old.data() || {};
  const paths = new Set([...parentPaths(oldData), ...parentPaths(data)]);
  const refs = [...paths].map((path) => db.doc(path));
  const parents = new Map((refs.length ? await tx.getAll(...refs) : []).map((p) => [p.ref.path, p]));
  const brand = parents.get("brands/" + data.brandId)?.data();
  const category = parents.get("categories/" + data.categoryId)?.data();
  const chart = parents.get("sizeCharts/" + data.sizeChartId)?.data();
  if (data.brandId && !brand) invalid("brandId", "Không tìm thấy thương hiệu.");
  if (data.categoryId && !category) invalid("categoryId", "Không tìm thấy danh mục.");
  const active = data.status === "ACTIVE";
  const changedChart = !creating && data.sizeChartId !== oldData.sizeChartId;
  if (active || changedChart) {
    const variants = await tx.get(db.collection("variants").where("productId", "==", ref.id).where("active", "==", true));
    if (active || variants.size) {
      const sizes = chartSizes(chart, data, category);
      if (variants.docs.some((v) => !sizes.has(v.get("size"))))
        throw unsellable("sizeChartId", "Có biến thể hoạt động dùng size ngoài bảng đã chọn.");
    }
    if (active) {
      if (!brand?.active || !category?.active) throw unsellable("categoryId", "Thương hiệu và danh mục phải đang hoạt động.");
      if (!Number.isSafeInteger(data.priceVnd) || data.priceVnd <= 0) throw unsellable("priceVnd", "Cần có giá bán hợp lệ.");
      if (!data.images.length) throw unsellable("images", "Cần ít nhất một ảnh kèm mô tả.");
      checkImages(data.images);
      textField(data.description, "description", 10, 3000, "Mô tả");
      textField(data.metaDescription, "metaDescription", 50, 160, "Mô tả SEO");
      if (variants.empty) throw unsellable("variants", "Cần ít nhất một biến thể đang hoạt động.");
      if (oldData.status !== "ACTIVE") data.publishedAt = FieldValue.serverTimestamp();
    }
  }
  if (active || oldData.status === "ACTIVE") {
    for (const parent of parents.values()) if (parent.exists) tx.update(parent.ref, stamp());
  }
  tx.set(ref, { ...data, ...stamp() }, { merge: true });
  return { id: ref.id };
}

async function saveVariant({ db, tx }, id, input) {
  const creating = !id;
  plainFields(input, creating ? ["productId", "size", "colorCode", "colorName", "stock"] : ["expectedRevision", "active"]);
  let ref;
  if (creating) {
    const pid = slug(input.productId, "productId");
    const size = oneOf(input.size, SIZES, "size", "Size");
    ref = db.collection("variants").doc([pid, size, slug(input.colorCode, "colorCode")].join("~"));
  } else ref = db.collection("variants").doc(docId(id));
  const old = await tx.get(ref);
  writable(old, creating, input.expectedRevision);
  const data = creating ? { productId: input.productId, size: input.size, colorCode: input.colorCode,
    colorName: textField(input.colorName, "colorName", 1, 80, "Tên màu"), stock: input.stock ?? 0, active: true } : old.data();
  if (creating && (!Number.isSafeInteger(data.stock) || data.stock < 0)) invalid("stock", "Tồn ban đầu là số nguyên không âm.");
  if (!creating) data.active = bool(input.active, "active");
  const productRef = db.collection("products").doc(data.productId);
  const product = (await tx.get(productRef)).data();
  if (!product) throw notFound();
  let chartRef = null;
  if (product.sizeChartId) chartRef = db.collection("sizeCharts").doc(docId(product.sizeChartId));
  if (data.active) {
    const chart = chartRef && (await tx.get(chartRef)).data();
    const category = product.categoryId && (await tx.get(db.collection("categories").doc(product.categoryId))).data();
    if (!chartSizes(chart, product, category).has(data.size))
      throw unsellable("size", "Size đang chọn không thuộc bảng size của sản phẩm.");
  } else if (product.status === "ACTIVE") {
    const others = await tx.get(db.collection("variants").where("productId", "==", data.productId).where("active", "==", true).limit(2));
    if (!others.docs.some((v) => v.id !== ref.id)) throw conflict("Hãy ẩn sản phẩm hoặc tạo biến thể thay thế trước khi ẩn biến thể cuối.", "active");
  }
  if (creating) {
    // A stable colour key serializes concurrent first uses on different products.
    const colorRef = db.collection("colorLabels").doc(data.colorCode);
    const label = await tx.get(colorRef);
    const legacy = !label.exists && await tx.get(db.collection("variants").where("colorCode", "==", data.colorCode).limit(1));
    const existing = label.data()?.name || (legacy && legacy.docs[0]?.get("colorName"));
    if (existing && existing.toLocaleLowerCase("vi") !== data.colorName.toLocaleLowerCase("vi"))
      throw conflict("Mã màu này đã dùng cho màu " + existing + ".", "colorName");
    if (existing) data.colorName = existing;
    if (!label.exists) tx.create(colorRef, { name: data.colorName });
    tx.create(ref, { ...data, revision: 1, updatedAt: FieldValue.serverTimestamp() });
  } else tx.update(ref, { active: data.active, ...stamp() });
  tx.update(productRef, stamp());
  if (product.status === "ACTIVE" && chartRef) tx.update(chartRef, stamp());
  return { id: ref.id };
}

export function writeResource(ctx, kind, id, input) {
  if (kind === "products") return saveProduct(ctx, id, input);
  if (kind === "variants") return saveVariant(ctx, id, input);
  if (kind === "categories" || kind === "brands") return saveReference(ctx, kind, id, input);
  throw notFound();
}

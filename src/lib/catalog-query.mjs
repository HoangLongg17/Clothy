export const MAX_QUERY_LENGTH = 80;
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const fields = ["q", "category", "brand", "size", "color"];
const labels = { q: "từ khóa", category: "danh mục", brand: "thương hiệu", size: "kích cỡ", color: "màu sắc", page: "trang" };

export function searchKey(value) {
  return value.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "")
    .replaceAll("đ", "d").trim().replace(/\s+/gu, " ");
}

export function parseCatalogQuery(params, scopedCategory) {
  let error = null;
  function read(key) {
    const raw = params instanceof URLSearchParams ? params.getAll(key) : params[key];
    if (Array.isArray(raw) && raw.length > 1) {
      error ??= { field: key, message: `Chỉ chọn một giá trị cho ${labels[key]}.` };
    }
    return (Array.isArray(raw) ? raw[0] : raw) ?? "";
  }
  const filters = {};
  for (const key of fields) {
    const raw = key === "category" && scopedCategory ? scopedCategory : read(key);
    const value = raw.trim();
    filters[key] = value;
    if (key === "q") {
      if (raw.length > MAX_QUERY_LENGTH) error ??= { field: key, message: "Từ khóa tìm kiếm tối đa 80 ký tự." };
    } else if (value && (key === "size" ? !SIZES.includes(value) : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))) {
      error ??= { field: key, message: `Giá trị ${labels[key]} không hợp lệ.` };
    }
  }
  const rawPage = read("page");
  const page = rawPage === "" ? 1 : Number(rawPage);
  if (rawPage && (!/^[1-9]\d*$/.test(rawPage) || !Number.isSafeInteger(page))) {
    error ??= { field: "page", message: "Số trang phải là số nguyên dương." };
  }
  return { filters, page, error };
}

export function catalogUrl(path, filters = {}, page = 1) {
  const query = new URLSearchParams();
  for (const key of fields) {
    if (filters[key] && !(key === "category" && path.startsWith("/danh-muc/"))) {
      query.set(key, filters[key]);
    }
  }
  if (page > 1) query.set("page", String(page));
  return query.size ? path + "?" + query : path;
}

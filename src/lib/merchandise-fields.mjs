import { invalid } from "./account-fields.mjs";

export const productPhotos = ["ao-thun-co-tron", "ao-khoac-nhe", "ao-so-mi-xanh", "quan-suong-nau"]
  .flatMap((id) => [id + "-v1.jpg", id + "-detail-mobile-v1.jpg", id + "-grid-v1.jpg", id + "-home-v1.jpg", id + "-mobile-v1.jpg"]);

export const statusNames = { ACTIVE: "Đang bán", HIDDEN: "Đã ẩn", DRAFT: "Bản nháp", LOCKED: "Bị khóa" };
export const orderNames = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" };
export const paymentNames = { COD_DUE: "Chờ thu", COD_COLLECTED: "Đã thu COD", SIM_PENDING: "Chờ xác nhận chuyển khoản", SIM_PAID: "Đã xác nhận", VOID: "Đã hủy" };

export function slug(value, field = "id") {
  if (typeof value !== "string" || value.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
    invalid(field, "Mã chỉ gồm chữ thường a–z, số và một dấu gạch ngang giữa các từ.");
  return value;
}

export function oneOf(value, choices, field, label) {
  if (!choices.includes(value)) invalid(field, label + " không hợp lệ.");
  return value;
}

export function docId(id) {
  if (typeof id !== "string" || !id || /[/\u0000-\u001f]/.test(id) || id === "." || id === ".." || /^__.*__$/.test(id) ||
      new TextEncoder().encode(id).length > 1500) invalid("id", "Mã không hợp lệ.");
  return id;
}

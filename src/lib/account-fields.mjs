export class Problem extends Error {
  constructor(status, code, message, field) {
    super(message);
    Object.assign(this, { status, code, field });
  }
}

export function invalid(field, message) {
  throw new Problem(400, "INVALID_FIELD", message, field);
}

export function plainFields(value, allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid(null, "Cần gửi một đối tượng JSON.");
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) invalid(key, "Trường này không được phép gửi.");
  }
  return value;
}

export function textField(value, field, min, max, label) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (typeof value !== "string" || trimmed.length < min || trimmed.length > max)
    invalid(field, label + " cần từ " + min + " đến " + max + " ký tự.");
  return trimmed;
}

export function fullName(value) {
  return textField(value, "displayName", 2, 80, "Họ tên");
}

export function emailField(value) {
  const email = typeof value === "string" ? value.trim() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    invalid("email", "Nhập địa chỉ email hợp lệ, tối đa 254 ký tự.");
  return email;
}

export function profileChanges(raw) {
  plainFields(raw, ["displayName", "phone", "address"]);
  if (!Object.keys(raw).length) invalid(null, "Chưa có thông tin cần lưu.");
  const data = {};
  if ("displayName" in raw) data.displayName = fullName(raw.displayName);
  if ("phone" in raw) {
    if (typeof raw.phone !== "string" || (raw.phone.trim() && !/^0\d{9}$/.test(raw.phone.trim())))
      invalid("phone", "Điện thoại gồm 10 chữ số, bắt đầu bằng 0.");
    data.phone = raw.phone.trim();
  }
  if ("address" in raw) data.address = raw.address === "" ? "" : textField(raw.address, "address", 10, 250, "Địa chỉ");
  return data;
}

export function registration(raw) {
  const displayName = fullName(raw.displayName);
  const email = emailField(raw.email);
  if (typeof raw.password !== "string" || raw.password.length < 8 || raw.password.length > 64)
    invalid("password", "Mật khẩu cần từ 8 đến 64 ký tự.");
  if (raw.password !== raw.confirm) invalid("confirm", "Mật khẩu xác nhận chưa khớp.");
  return { displayName, email };
}

export function safeReturn(value, fallback = "/") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
      /[\\\s#]/.test(value)) return fallback;
  try {
    const dest = new URL(value, "https://clothy.invalid");
    const route = /^\/(?:$|(?:danh-muc|san-pham)(?:\/[a-z0-9-]+)?$|tim-kiem$|gio-hang$|thanh-toan$|tai-khoan(?:\/ho-so|\/don-hang(?:\/[a-zA-Z0-9_-]+)?)?$|admin(?:\/[a-zA-Z0-9_~-]+)*$)/;
    return dest.origin === "https://clothy.invalid" && route.test(dest.pathname) ? dest.pathname + dest.search : fallback;
  } catch { return fallback; }
}

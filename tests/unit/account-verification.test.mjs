import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { emailField, newPassword, registration, safeReturn } from "../../src/lib/account-fields.mjs";

// Only in-memory doubles. Exercise the real route handlers without any credentials.
const docs = new Map();
let live, token;
const db = {
  collection: (name) => ({ doc: (id) => name + "/" + id }),
  runTransaction: (fn) => fn({
    get: async (ref) => ({ exists: docs.has(ref), data: () => docs.get(ref) }),
    create(ref, data) { assert.ok(!docs.has(ref)); docs.set(ref, data); },
    update(ref, data) { assert.ok(docs.has(ref)); docs.set(ref, { ...docs.get(ref), ...data }); },
  }),
};
globalThis.accountTest = { db, auth: {
  async verifyIdToken(value, revocation) {
    assert.equal(revocation, true);
    if (value !== "sample") throw Object.assign(new Error(), { code: "auth/id-token-revoked" });
    return token;
  },
  async getUser(uid) { assert.equal(uid, live.uid); return live; },
} };
const moduleUrl = (code) => ({ url: "data:text/javascript," + encodeURIComponent(code), shortCircuit: true });
registerHooks({ resolve(name, context, next) {
  if (name === "firebase/auth") return moduleUrl(`
    const sdk = globalThis.accountTest.browser;
    export const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
    export const reauthenticateWithCredential = (...args) => sdk.reauth(...args);
    export const reload = () => sdk.events.push("reload");
    export const sendEmailVerification = () => sdk.send("current");
    export const verifyBeforeUpdateEmail = (_, email) => sdk.send(email);
  `);
  if (name === "@/lib/private-client") return moduleUrl("export const privateApi = () => globalThis.accountTest.browser.bootstrap()");
  if (name === "server-only") return moduleUrl("");
  if (name === "firebase-admin/auth") return moduleUrl("export const getAuth = () => globalThis.accountTest.auth");
  if (name.endsWith("/firebase-admin.js")) return moduleUrl("export const catalogApp = () => null, catalogDb = () => globalThis.accountTest.db");
  if (name.startsWith("@/")) {
    const file = /\.m?js$/.test(name) ? name : name + ".js";
    return next(new URL("../../src/" + file.slice(2), import.meta.url).href, context);
  }
  return next(name, context);
} });
const boot = await import("../../src/app/api/me/bootstrap/route.js");
const me = await import("../../src/app/api/me/route.js");
const orders = await import("../../src/app/api/orders/route.js");
const cart = await import("../../src/app/api/me/cart/route.js");
const quote = await import("../../src/app/api/checkout/quote/route.js");
const { accountRoute } = await import("../../src/lib/server/private-http.js");
const admin = (req) => accountRoute(req, true, () => ({ allowed: true }));
const userKey = "users/one";
function refresh() {
  token = { uid: live.uid, email: live.email, email_verified: live.emailVerified, admin: live.customClaims.admin };
}
beforeEach(() => {
  docs.clear();
  live = { uid: "one", email: "one@example.org", emailVerified: false, customClaims: {} };
  refresh();
  docs.set(userKey, { accountType: "CUSTOMER", status: "ACTIVE", email: live.email, emailKey: live.email,
    displayName: "Một", phone: "0900000001", address: "Địa chỉ trước đây", cartRevision: 4 });
});
async function call(fn, expected, body, bearer = "sample") {
  const req = new Request("https://example.invalid/", {
    method: body ? "POST" : "GET", headers: { authorization: "Bearer " + bearer }, body: JSON.stringify(body),
  });
  const response = await fn(req);
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  return data;
}

for (const [id, value, ok] of [
  ["01", "Abc!123", false], ["02", "Abc!1234", true], ["03", "A!" + "a".repeat(62), true],
  ["04", "A!" + "a".repeat(63), false], ["05", "clothy123!", false], ["06", "Clothy123", false],
  ["07", "clothy123", false], ["08", "Clothy!shop", true], ["space", "Clothy 123", false],
  ["uppercase only with symbol", "CLOTHY__+", true], ["equals", "Clothy=shop", true],
]) test("PW-" + id, () => {
  const check = () => newPassword(value, value);
  if (ok) assert.doesNotThrow(check);
  else assert.throws(check, { field: "password" });
});
test("PW-09 confirmation", () => assert.throws(() => newPassword("Clothy123!", "different"), { field: "confirm" }));
test("Tên, email ngoài Gmail, giới hạn và định dạng", () => {
  const form = { displayName: "  An ", email: " a@school.edu.vn ", password: "Clothy!shop", confirm: "Clothy!shop" };
  assert.deepEqual(registration(form), { displayName: "An", email: "a@school.edu.vn" });
  for (const displayName of [" x ", "a".repeat(81)]) assert.throws(() => registration({ ...form, displayName }));
  for (const email of ["test@", "a b@test.org", "a".repeat(250) + "@x.org"]) assert.throws(() => emailField(email));
});
test("returnTo chỉ nhận đường nội bộ hợp lệ", () => {
  const target = "/san-pham/ao?size=M&color=den";
  assert.equal(safeReturn(target), target);
  for (const url of ["//evil.org", "/\\evil.org", "https://evil.org", "/%2fevil.org", "/tai-khoan/xac-minh-email", "/x/..//evil.org", "/\t/evil.org"])
    assert.equal(safeReturn(url), "/");
});
test("Bootstrap lặp giữ một UID, không nhận quyền hay UID từ client", async () => {
  docs.clear();
  await call(boot.POST, 409, {});
  for (const extra of [{ uid: "other" }, { admin: true }, { email_verified: true }, { email: "other@example.org" }])
    await call(boot.POST, 400, extra);
  for (let i = 0; i < 2; i++) assert.deepEqual(await call(boot.POST, 200, { displayName: "Một" }),
    { uid: "one", email: live.email, needsVerification: true });
  assert.equal(docs.size, 1);
  assert.equal(docs.get(userKey).status, "ACTIVE");
  assert.equal(docs.get(userKey).accountType, "CUSTOMER");
});
test("Khách cũ chưa xác minh không đọc hồ sơ qua bootstrap", async () => {
  assert.deepEqual(await call(boot.POST, 200, {}), { uid: live.uid, email: live.email, needsVerification: true });
});
test("403 cả API giỏ, báo giá, đọc và tạo đơn, sửa hồ sơ", async () => {
  for (const [fn, body] of [[me.GET], [me.PATCH, { phone: "" }], [cart.GET], [quote.POST, {}], [orders.GET], [orders.POST, {}], [admin]])
    assert.equal((await call(fn, 403, body)).error.code, "EMAIL_NOT_VERIFIED");
  assert.equal(docs.get(userKey).phone, "0900000001");
});
test("Token sai, bị thu hồi, cũ hoặc tài khoản vô hiệu", async () => {
  await call(me.GET, 401, undefined, "invalid");
  live.emailVerified = true;
  await call(me.GET, 401);
  refresh();
  live.email = "changed@example.org";
  await call(boot.POST, 401, {});
  refresh();
  live.disabled = true;
  await call(me.GET, 401);
});
test("Xác minh và đồng bộ email sau gián đoạn, giữ dữ liệu UID và bản chụp", async () => {
  const before = docs.get(userKey);
  docs.set("users/one/cart/abc", { qty: 2 });
  docs.set("orders/abc", { uid: "one", email: before.email });
  live.email = "New@example.org";
  refresh();
  await call(boot.POST, 200, {});
  assert.equal(docs.get(userKey).email, before.email);
  live.emailVerified = true;
  refresh();
  const profile = await call(me.GET, 200);
  assert.equal(profile.email, live.email);
  assert.equal(profile.uid, live.uid);
  assert.equal(docs.get(userKey).emailKey, "new@example.org");
  for (const key of ["phone", "address", "displayName", "status", "cartRevision"]) assert.equal(docs.get(userKey)[key], before[key]);
  assert.deepEqual(docs.get("users/one/cart/abc"), { qty: 2 });
  assert.equal(docs.get("orders/abc").email, before.email);
  await call(boot.POST, 200, {});
  assert.equal(docs.size, 3);
});
test("Hồ sơ riêng theo UID, email và quyền chỉ đọc", async () => {
  live.emailVerified = true; refresh();
  docs.set("users/two", { phone: "0900000002" });
  for (const body of [{ email: live.email }, { accountType: "ADMIN" }, { uid: "two", phone: "" }]) await call(me.PATCH, 400, body);
  await call(me.PATCH, 200, { phone: "0900000003" });
  assert.equal(docs.get("users/two").phone, "0900000002");
  assert.equal((await call(me.GET, 200)).phone, "0900000003");
});
test("LOCKED chặn cả bootstrap và đơn, mở lại vẫn cần xác minh", async () => {
  docs.get(userKey).status = "LOCKED";
  for (const verified of [false, true]) {
    live.emailVerified = verified; refresh();
    for (const [fn, body] of [[boot.POST, {}], [me.GET], [orders.POST, {}]])
      assert.equal((await call(fn, 403, body)).error.code, "ACCOUNT_LOCKED");
  }
  docs.get(userKey).status = "ACTIVE";
  await call(me.GET, 200);
  live.emailVerified = false; refresh();
  await call(me.GET, 403);
});
test("Admin chưa xác minh cần đúng hồ sơ, claim hiện tại, token và ACTIVE", async () => {
  live.customClaims.admin = true; refresh();
  await call(admin, 403);
  docs.get(userKey).accountType = "ADMIN";
  await call(admin, 200);
  assert.equal((await call(boot.POST, 200, {})).isAdmin, true);
  docs.get(userKey).status = "LOCKED";
  await call(admin, 403);
  docs.get(userKey).status = "ACTIVE";
  live.customClaims.admin = false;
  await call(admin, 403);
  await call(me.GET, 403);
  refresh(); live.customClaims.admin = true;
  await call(admin, 403);
});

const browser = globalThis.accountTest.browser = {
  reauth() { this.events.push("reauth"); },
  async bootstrap() {
    this.events.push("bootstrap");
    const res = await boot.POST(new Request("https://example.invalid/", {
      method: "POST", headers: { authorization: "Bearer sample" }, body: "{}",
    }));
    const result = await res.json();
    if (!res.ok) throw result.error;
    return result;
  },
  send(address) {
    this.events.push(address);
    if (this.failure) throw Object.assign(new Error(), { code: this.failure });
  },
};
globalThis.localStorage = {
  values: new Map(),
  getItem(key) { return this.values.get(key); },
  setItem(key, value) { this.values.set(key, value); },
  removeItem(key) { this.values.delete(key); },
};
const { remaining, sendVerification, currentAccount, receipt } = await import("../../src/components/account/verification.js");
const auth = {};
beforeEach(() => {
  browser.events = [];
  browser.failure = null;
  auth.currentUser = { ...live, getIdToken(force) { assert.equal(force, true); browser.events.push("refresh"); } };
  localStorage.values.set("clothy:verification:one", "{}");
});
test("Gửi lại chờ 60 giây, tải trang không tự gửi thư", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  await sendVerification(auth, null, live.uid);
  assert.deepEqual(browser.events, ["reload", "refresh", "bootstrap", "current"]);
  const last = receipt(live.uid, live.email);
  assert.equal(remaining(last), 60);
  t.mock.timers.tick(59999);
  await assert.rejects(sendVerification(auth, null, live.uid), { code: "WAIT" });
  await currentAccount(auth, null);
  assert.equal(browser.events.filter((e) => e === "current").length, 1);
  t.mock.timers.tick(1);
  await sendVerification(auth, null, live.uid);
  assert.equal(browser.events.filter((e) => e === "current").length, 2);
});
test("Lỗi mạng và giới hạn gửi không tạo lại UID, cho thử lại", async () => {
  for (const code of ["auth/network-request-failed", "auth/too-many-requests"]) {
    browser.failure = code;
    await assert.rejects(sendVerification(auth, null, live.uid), { code });
    assert.equal(receipt(live.uid, live.email), null);
  }
  browser.failure = null;
  await sendVerification(auth, null, live.uid);
  assert.equal(docs.size, 1);
});
test("Sửa email cần xác thực lại, giữ địa chỉ cũ khi mới gửi yêu cầu", async () => {
  const change = { email: "other@example.org", password: "sample" };
  await assert.rejects(sendVerification(auth, null, live.uid, { ...change, email: "bad" }), { field: "email" });
  await assert.rejects(sendVerification(auth, null, live.uid, { ...change, password: "" }), { field: "password" });
  browser.failure = "auth/email-already-in-use";
  await assert.rejects(sendVerification(auth, null, live.uid, change), { code: browser.failure });
  browser.failure = null;
  browser.events = [];
  await sendVerification(auth, null, live.uid, change);
  assert.deepEqual(browser.events, ["reauth", "reload", "refresh", "bootstrap", change.email]);
  assert.equal(receipt(live.uid, live.email).to, change.email);
  assert.equal(docs.get(userKey).email, live.email);
});
test("Chặn gửi nếu bị khóa, đổi phiên hoặc vừa xác minh trên thiết bị khác", async () => {
  await assert.rejects(sendVerification(auth, null, "two"), { code: "AUTH_REQUIRED" });
  docs.get(userKey).status = "LOCKED";
  await assert.rejects(sendVerification(auth, null, live.uid), { code: "ACCOUNT_LOCKED" });
  docs.get(userKey).status = "ACTIVE";
  auth.currentUser.emailVerified = live.emailVerified = true;
  refresh();
  const change = { email: "other@example.org", password: "sample" };
  assert.ok(!(await sendVerification(auth, null, live.uid, change)).needsVerification);
  assert.ok(!browser.events.includes(change.email) && !browser.events.includes("current"));
});

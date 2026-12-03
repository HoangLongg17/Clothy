import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { registration, safeReturn } from "../../src/lib/account-fields.mjs";

const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
for (const host of [process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST])
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host || "")) throw new Error("Cần chạy cả hai Firebase Emulator cục bộ.");
if (!projectId?.startsWith("demo-")) throw new Error("Dùng project demo-* của Firebase Emulator.");
const app = initializeApp({ projectId }), db = getFirestore(app);
const prefix = "qa-" + randomUUID().slice(0, 8);
const pass = "Clothy-local-64";
const users = {};
let server, origin;
const authHost = "http://" + process.env.FIREBASE_AUTH_EMULATOR_HOST;
async function identity(action, value) {
  const res = await fetch(authHost + "/identitytoolkit.googleapis.com/v1/accounts:" + action + "?key=demo-key", {
    method:"POST", headers: { "Content-Type":"application/json" }, body: JSON.stringify(value) });
  return { status: res.status, data: await res.json() };
}
async function call(path, token, method = "GET", body, expect = 200) {
  const res = await fetch(origin + path, { method, headers: { ...(token ? { Authorization:"Bearer " + token } : {}), "Content-Type":"application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(25000) });
  const data = await res.json();
  assert.equal(res.status, expect, method + " " + path + " " + JSON.stringify(data));
  assert.match(res.headers.get("cache-control") || "", /no-store/);
  return data;
}
before(async () => {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname","127.0.0.1","--port","0"], {
    env: { ...process.env, FIREBASE_PROJECT_ID: projectId, NEXT_TELEMETRY_DISABLED:"1" }, stdio:["ignore","pipe","inherit"] });
  for await (const line of createInterface({ input: server.stdout })) {
    const found = line.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (found) { origin = found[0]; break; }
  }
  assert.ok(origin, "Chạy npm run build trước.");
  for (const who of ["a","b","admin"]) {
    const email = prefix + "-" + who + "@example.test";
    const created = await identity("signUp", { email, password:pass, returnSecureToken:true });
    assert.equal(created.status,200, JSON.stringify(created.data.error));
    users[who] = { uid: created.data.localId, token:created.data.idToken, email };
    if (who !== "a") await call("/api/me/bootstrap", users[who].token, "POST", { displayName:"Khách " + who });
  }
  await promisify(execFile)(process.execPath, ["--conditions=react-server", "scripts/account-role.mjs", "grant", users.admin.uid],
    { env:{ ...process.env, FIREBASE_PROJECT_ID:projectId } });
  users.admin.token = (await identity("signInWithPassword",{ email:users.admin.email, password:pass, returnSecureToken:true })).data.idToken;
}, { timeout: 90000 });
after(async () => { server?.kill(); await db.terminate(); await deleteApp(app); });

test("FR-12/13/17 · đăng ký, phục hồi hồ sơ, đăng nhập và đường quay lại", async () => {
  const a = users.a;
  for (const values of [{ displayName:"X", password:pass, confirm:pass }, { displayName:"An An", password:"1234567", confirm:"1234567" },
    { displayName:"An An", password:pass, confirm:"different" }]) assert.throws(() => registration({ ...values, email:a.email }));
  assert.equal(safeReturn("/san-pham/ao-thun?size=M&color=den"), "/san-pham/ao-thun?size=M&color=den");
  assert.equal(safeReturn("https://example.org"), "/");
  assert.equal(safeReturn("//example.org"), "/");
  await call("/api/me/bootstrap", a.token, "POST", {}, 409);
  const [first, retry] = await Promise.all([1,2].map(() => call("/api/me/bootstrap", a.token, "POST", { displayName:"Khách Một" })));
  assert.deepEqual(first,retry); assert.equal(first.isAdmin,false); assert.equal(first.status,"ACTIVE");
  assert.equal((await db.collection("users").where("emailKey","==",a.email).get()).size,1);
  assert.equal((await identity("signUp",{ email:a.email,password:pass,returnSecureToken:true })).status,400);
  assert.equal((await identity("signInWithPassword",{ email:a.email,password:"incorrect",returnSecureToken:true })).status,400);
});

test("FR-14/15/34 · truy cập riêng tư, hồ sơ, bản chụp đơn và hai điều kiện quyền quản trị", async () => {
  const { a,b,admin } = users;
  await call("/api/me",null,"GET",null,401);
  await call("/api/admin/products",b.token,"GET",null,403);
  await call("/api/me",b.token,"PATCH",{ role:"ADMIN" },400);
  await call("/api/me",a.token,"PATCH",{ phone:"123" },400);
  const order = db.collection("orders").doc(prefix);
  await order.set({ uid:a.uid, createdAt:Timestamp.now(), grandTotal:240000, orderStatus:"PENDING", paymentStatus:"COD_DUE",
    shipTo:{ recipientName:"Người Nhận", phone:"0900000001", address:"Địa chỉ cũ khi mua" }, items:[], privateNote:"internal" });
  await call("/api/me",a.token,"PATCH",{ displayName:"Minh Anh", phone:"0900000002", address:"Địa chỉ mới của hồ sơ" });
  assert.equal((await call("/api/me",a.token)).phone,"0900000002");
  const snapshot = await call("/api/orders/" + prefix,a.token);
  assert.equal(snapshot.shipTo.name,"Người Nhận"); assert.equal(snapshot.shipTo.address,"Địa chỉ cũ khi mua");
  await call("/api/orders/" + prefix,b.token,"GET",null,404);
  assert.deepEqual((await call("/api/orders",b.token)).items,[]);
  const ownDocument = "http://" + process.env.FIRESTORE_EMULATOR_HOST + "/v1/projects/" + projectId + "/databases/(default)/documents/users/" + a.uid;
  assert.equal((await fetch(ownDocument, { headers: { Authorization:"Bearer " + a.token } })).status,403);
  const adminRef = db.doc("users/" + admin.uid);
  await adminRef.update({ accountType:"CUSTOMER" });
  await call("/api/admin/products",admin.token,"GET",null,403);
  await adminRef.update({ accountType:"ADMIN" });
  const bRef = db.doc("users/" + b.uid);
  await bRef.update({ accountType:"ADMIN" }); await call("/api/admin/products",b.token,"GET",null,403);
  await bRef.update({ accountType:"CUSTOMER" });
});

test("FR-35/36/37 · liên kết cha, bảng size, SKU, công bố, ẩn và xung đột phiên bản", async () => {
  const token = users.admin.token;
  const write = (path, method, body, status) => call("/api/admin/" + path,token,method,body,status);
  const get = (path) => call("/api/admin/" + path,token);
  async function patch(path,data,status=200) { return write(path,"PATCH",{ expectedRevision:(await get(path)).revision, ...data },status); }
  for (const kind of ["categories","brands"]) {
    const data = { id:prefix, name:"Mẫu nghiệm thu", ...(kind === "categories" ? {measureType:"CHEST"} : {}) };
    await write(kind,"POST",data,201); await write(kind,"POST",data,409);
    await patch(kind + "/" + prefix,{ name:"Tên cập nhật" });
  }
  const path = "products/" + prefix;
  const data = { id:prefix, name:"Áo kiểm thử", categoryId:prefix, brandId:prefix, priceVnd:200000,
    description:"Chiếc áo dùng để đối chiếu khi nghiệm thu.", metaDescription:"Áo thiết kế cho buổi nghiệm thu của cửa hàng CLOTHY với thông tin chi tiết đầy đủ.",
    images:[{ file:"ao-thun-co-tron-v1.jpg", alt:"Áo thun đen" }] };
  await write("products","POST",data,201); assert.equal((await get(path)).status,"DRAFT");
  await patch(path,{ status:"ACTIVE" },422);
  await db.doc("sizeCharts/" + prefix + "~" + prefix).set({ brandId:prefix, categoryId:prefix, measureType:"CHEST", rows:[{size:"M",minCm:90,maxCm:96}] });
  await patch(path,{status:"ACTIVE"},422);
  const sku = { productId:prefix, size:"M", colorCode:"den", colorName:"Đen", stock:0 };
  await write("variants","POST",{ ...sku,size:"XS" },422);
  const variant = await write("variants","POST",sku,201);
  await write("variants","POST",sku,409);
  await patch(path,{ status:"ACTIVE" }); const saved = await get(path);
  const publicItem = await fetch(origin + "/api/products/" + prefix);
  assert.equal(publicItem.status,200); assert.equal((await publicItem.json()).soldOut,true);
  await patch("categories/" + prefix,{ active:false },409); await patch("brands/" + prefix,{ active:false },409);
  await patch("variants/" + variant.id,{ active:false },409);
  await patch("variants/" + variant.id,{ size:"L" },400);
  await patch(path,{ priceVnd:230000 }); await write(path,"PATCH",{ expectedRevision:saved.revision,name:"Tên cũ" },409);
  await patch(path,{ status:"HIDDEN" });
  assert.equal((await fetch(origin + "/api/products/" + prefix)).status,404);
  assert.equal((await fetch(origin + "/san-pham/" + prefix)).status,404);
  await patch("variants/" + variant.id,{ active:false });
  assert.equal((await get("variants/" + variant.id)).stock,0);
  await patch("categories/" + prefix,{ active:false }); await patch("brands/" + prefix,{ active:false });
  await patch("categories/" + prefix,{ active:true });
  assert.equal((await get("categories/" + prefix)).id,prefix);
  await patch("brands/" + prefix,{ active:true });
  await patch("variants/" + variant.id,{ active:true });
  const catPath = "categories/" + prefix;
  const [pBefore,cBefore] = await Promise.all([get(path),get(catPath)]);
  const racing = await Promise.all([[path,{ status:"ACTIVE",expectedRevision:pBefore.revision }],
    [catPath,{ active:false,expectedRevision:cBefore.revision }]].map(([uri, body]) =>
      fetch(origin + "/api/admin/" + uri, { method:"PATCH",headers:{ "Content-Type":"application/json",Authorization:"Bearer " + token },body:JSON.stringify(body) })));
  const results = racing.map((res) => res.status);
  assert.equal(results.filter((status) => status === 200).length,1);
  assert.ok(results.every((status) => [200,409,422].includes(status)));
  const [pAfter,cAfter] = await Promise.all([get(path),get(catPath)]);
  assert.ok(pAfter.status !== "ACTIVE" || cAfter.active);

});

test("FR-39 · tạo đúng cặp, chuẩn hóa khoảng đo, từ chối xung đột và phiên bản cũ", async () => {
  const id = prefix + "-chart";
  const token = users.admin.token;
  const path = "/api/admin/size-charts", detail = path + "/" + id + "~" + id;
  const small = { size: "S", minCm: 64, maxCm: 70.5 }, medium = { size: "M", minCm: 70.5, maxCm: 77 };
  const body = { brandId: id, categoryId: id, measureType: "WAIST", instruction: "Đo quanh eo.", rows: [medium, small] };
  await call(path, null, "POST", body, 401);
  await call(path, users.b.token, "POST", body, 403);
  await call("/api/admin/categories", token, "POST", { id, name: "Quần thử", measureType: "WAIST" }, 201);
  await call("/api/admin/brands", token, "POST", { id, name: "Thương hiệu thử" }, 201);
  await call(path, token, "POST", { ...body, measureType: "CHEST" }, 400);
  await call(path, token, "POST", { ...body, categoryId: id + "-absent" }, 400);
  await call(path, token, "POST", { ...body, instruction: " " }, 400);
  assert.equal((await call(path, token, "POST", body, 201)).id, id + "~" + id);
  await call(path, token, "POST", body, 409);
  const initial = await call(detail, token);
  assert.deepEqual(initial.rows, [small, medium]);
  assert.ok((await call(path, token)).items.some((item) => item.id === initial.id));
  const version = { expectedRevision: initial.revision };
  await call(detail, token, "PATCH", { ...version, brandId: prefix }, 400);
  const malformed = await call(detail, token, "PATCH", { ...version, rows: [{ ...small, minCm: "64" }] }, 400);
  assert.equal(malformed.error.field, "rows.0.minCm");
  for (const [rows, field] of [
    [[], "rows"], [[small, { ...medium, size: "S" }], "rows.1.size"],
    [[{ ...medium, minCm: 69 }, small], "rows.0.minCm"], [[{ ...small, maxCm: 64 }], "rows.0.maxCm"],
    [[{ ...small, minCm: 39.9 }], "rows.0.minCm"], [[{ ...medium, maxCm: 201 }], "rows.0.maxCm"],
  ]) {
    const rejected = await call(detail, token, "PATCH", { ...version, rows }, 422);
    assert.equal(rejected.error.field, field);
  }
  assert.deepEqual(await call(detail, token), initial);
  const revised = [{ ...small, maxCm: 69 }, medium];
  await call(detail, token, "PATCH", { ...version, rows: revised });
  await call(detail, token, "PATCH", { ...version, instruction: "Hướng dẫn cũ." }, 409);
  const saved = await call(detail, token);
  assert.deepEqual(saved.rows, revised);
  assert.equal(saved.revision, initial.revision + 1);
  assert.equal(saved.instruction, body.instruction);
  assert.ok((await db.doc("sizeCharts/" + saved.id).get()).get("updatedAt").toMillis());
});

test("FR-39 · bảo vệ size của SKU hoạt động kể cả hết hàng và khi công bố đồng thời", async () => {
  const id = prefix + "-used", chartId = id + "~" + id;
  const token = users.admin.token, chartPath = "/api/admin/size-charts/" + chartId;
  const small = { size: "S", minCm: 84, maxCm: 90 }, medium = { size: "M", minCm: 90, maxCm: 96 };
  const chart = { brandId: id, categoryId: id, measureType: "CHEST", rows: [small, medium] };
  const product = { name: "Áo thử FR39", brandId: id, categoryId: id, sizeChartId: chartId, status: "ACTIVE", priceVnd: 100000,
    publishedAt: Timestamp.now(), description: "Mẫu áo để đối chiếu bảng kích cỡ.", metaDescription: "Đây là mẫu áo dùng để kiểm tra việc công bố sản phẩm và chỉnh sửa bảng kích cỡ.",
    images: [{ file: "ao-thun-co-tron-v1.jpg", alt: "Áo thun đen" }] };
  const variant = { colorCode: "den", colorName: "Đen", active: true, stock: 0 };
  const batch = db.batch();
  batch.set(db.doc("brands/" + id), { name: "Nhãn thử", active: true });
  batch.set(db.doc("categories/" + id), { name: "Áo thử", active: true, measureType: "CHEST" });
  batch.set(db.doc("sizeCharts/" + chartId), chart); // Older charts have neither revision nor instruction.
  batch.set(db.doc("products/" + id), product);
  batch.set(db.doc("variants/" + id + "~M~den"), { ...variant, productId: id, size: "M" });
  batch.set(db.doc("variants/" + id + "~S~den"), { ...variant, productId: id, size: "S", active: false });
  const draft = id + "-draft";
  batch.set(db.doc("products/" + draft), { ...product, status: "DRAFT" });
  batch.set(db.doc("variants/" + draft + "~S~den"), { ...variant, productId: draft, size: "S" });
  await batch.commit();
  const denied = await call(chartPath, token, "PATCH", { expectedRevision: 0, rows: [small] }, 422);
  assert.equal(denied.error.code, "SIZE_IN_USE");
  await call(chartPath, token, "PATCH", { expectedRevision: 0, rows: [medium], instruction: "Giữ thước ngang." });
  const publicProduct = await (await fetch(origin + "/api/products/" + id)).json();
  assert.deepEqual(publicProduct.sizeChart.rows, [medium]);
  assert.equal(publicProduct.sizeChart.instruction, "Giữ thước ngang.");
  const advice = await fetch(origin + "/api/size-advice", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId: id, measurementCm: 96 }) });
  assert.equal((await advice.json()).size, "M");
  await call(chartPath, token, "PATCH", { expectedRevision: 1, rows: [small, medium] });
  const draftPath = "/api/admin/products/" + draft;
  const racing = await Promise.all([[chartPath, { expectedRevision: 2, rows: [medium] }], [draftPath, { expectedRevision: 0, status: "ACTIVE" }]]
    .map(([url, body]) => fetch(origin + url, { method: "PATCH", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body) })));
  assert.equal(racing.filter((r) => r.status === 200).length, 1);
  assert.ok(racing.every((r) => [200, 409, 422].includes(r.status)));
  const [currentChart, currentProduct] = await Promise.all([call(chartPath, token), call(draftPath, token)]);
  assert.ok(currentProduct.status !== "ACTIVE" || currentChart.rows.some((row) => row.size === "S"));
});

test("FR-40/41 · tìm khách, đúng chủ đơn, khóa phiên cũ, giữ giỏ và nhật ký", async () => {
  const { a,admin } = users;
  const path = "/api/admin/customers/" + a.uid;
  const orders = (await call(path,admin.token)).orders.items;
  assert.deepEqual(orders.map((o) => o.id),[prefix]); assert.equal("privateNote" in orders[0],false);
  const found = await call("/api/admin/customers?email=" + encodeURIComponent(a.email.toUpperCase().slice(0,-3)),admin.token);
  assert.deepEqual(found.items.map((u) => u.uid),[a.uid]);
  await call("/api/admin/customers/" + admin.uid,admin.token,"PATCH",{ expectedRevision:0,status:"LOCKED",reason:"Đối chiếu hồ sơ" },403);
  const cart = db.doc("users/" + a.uid + "/cart/demo"); await cart.set({ quantity:2 });
  const before = (await call(path,admin.token)).profile;
  await call(path,admin.token,"PATCH",{ expectedRevision:before.revision,status:"LOCKED",reason:"Đối chiếu theo yêu cầu" });
  for (const uri of ["/api/me","/api/orders"]) {
    const result=await call(uri,a.token,"GET",null,403); assert.equal(result.error.code,"ACCOUNT_LOCKED");
  }
  await call("/api/me",a.token,"PATCH",{ displayName:"Khách Đổi" },403);
  const locked = (await call(path,admin.token)).profile;
  assert.ok(locked.statusChangedAt); assert.equal(locked.statusReason,"Đối chiếu theo yêu cầu");
  await call(path,admin.token,"PATCH",{ expectedRevision:locked.revision,status:"ACTIVE",reason:"Đã đối chiếu xong" });
  assert.equal((await call("/api/me",a.token)).status,"ACTIVE"); assert.equal((await cart.get()).get("quantity"),2);
  assert.deepEqual((await call("/api/orders",a.token)).items.map((o) => o.id),[prefix]);
  const events = await db.collection("adminEvents").where("targetId","==",a.uid).get();
  assert.deepEqual(events.docs.map((s) => s.get("action")).sort(),["LOCK_CUSTOMER","UNLOCK_CUSTOMER"]);
  for (const e of events.docs) { assert.ok(e.get("createdAt")); assert.equal(e.get("actorUid"),admin.uid); }
});

test("FR-16 · nhận liên kết đặt lại trong Auth Emulator và đăng nhập bằng mật khẩu mới", async () => {
  const { email } = users.b;
  assert.equal((await identity("sendOobCode",{ requestType:"PASSWORD_RESET", email })).status,200);
  const codes = await (await fetch(authHost + "/emulator/v1/projects/" + projectId + "/oobCodes")).json();
  const code = codes.oobCodes.find((c) => c.email === email && c.requestType === "PASSWORD_RESET");
  assert.ok(code);
  const next = pass + "-new";
  assert.equal((await identity("resetPassword",{ oobCode:code.oobCode, newPassword:next })).status,200);
  assert.equal((await identity("signInWithPassword",{ email,password:next,returnSecureToken:true })).status,200);
  assert.equal((await identity("signInWithPassword",{ email,password:pass,returnSecureToken:true })).status,400);
});

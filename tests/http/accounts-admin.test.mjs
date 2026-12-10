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
async function seedOrderCatalog({ productId, variantId, stock, couponCode, maxUses = 10 }) {
  const brandId = productId + "-brand", categoryId = productId + "-category";
  const sizeChartId = brandId + "~" + categoryId;
  const batch = db.batch();
  batch.set(db.doc("brands/" + brandId), { name: "Nhãn đặt đơn", active: true });
  batch.set(db.doc("categories/" + categoryId), { name: "Áo đặt đơn", measureType: "CHEST", active: true });
  batch.set(db.doc("sizeCharts/" + sizeChartId), {
    brandId, categoryId, measureType: "CHEST", instruction: "Đo quanh ngực.",
    rows: [{ size: "M", minCm: 90, maxCm: 96 }],
  });
  batch.set(db.doc("products/" + productId), {
    name: "Áo kiểm thử đặt đơn", brandId, categoryId, sizeChartId, priceVnd: 200000, status: "ACTIVE",
    description: "Áo mẫu được dùng để kiểm thử luồng đặt đơn.",
    metaDescription: "Áo mẫu kiểm thử luồng đặt đơn của cửa hàng với thông tin mô tả đầy đủ.",
    images: [{ file: "ao-thun-co-tron-v1.jpg", alt: "Áo kiểm thử" }],
  });
  batch.set(db.doc("variants/" + variantId), {
    productId, size: "M", colorCode: "den", colorName: "Đen", stock, active: true,
  });
  if (couponCode) batch.set(db.doc("coupons/" + couponCode), {
    active: true, type: "PERCENT", value: 10, minSubtotal: 0, maxDiscount: null,
    startsAt: Timestamp.fromMillis(Date.now() - 60000),
    endsAt: Timestamp.fromMillis(Date.now() + 3600000), maxUses, usedCount: 0,
  });
  await batch.commit();
}
async function addCartLine(uid, productId, variantId, quantity) {
  const userRef = db.doc("users/" + uid);
  const user = await userRef.get();
  const cartRevision = Number(user.get("cartRevision") || 0) + 1;
  await Promise.all([
    userRef.update({ cartRevision }),
    userRef.collection("cart").doc(variantId).set({
      variantId, productId, quantity, priceSeenVnd: 200000,
    }),
  ]);
  return cartRevision;
}
async function clearCartAndBumpRevision(uid) {
  const userRef = db.doc("users/" + uid);
  const [user, cart] = await Promise.all([userRef.get(), userRef.collection("cart").get()]);
  const batch = db.batch();
  for (const line of cart.docs) batch.delete(line.ref);
  const cartRevision = Number(user.get("cartRevision") || 0) + 1;
  batch.update(userRef, { cartRevision });
  await batch.commit();
  return cartRevision;
}
function checkoutPayload(quote, paymentMethod, couponCode) {
  return {
    cartRevision: quote.cartRevision,
    paymentMethod,
    ...(couponCode ? { couponCode } : {}),
    shipTo: { recipientName: "Người nhận thử", phone: "0900000001", address: "Địa chỉ kiểm thử đặt đơn" },
    expected: {
      items: quote.items.map((item) => ({
        variantId: item.variantId, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: item.lineTotal,
      })),
      subtotal: quote.subtotal, discount: quote.discount, shippingFee: quote.shippingFee, grandTotal: quote.grandTotal,
    },
  };
}
before(async () => {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname","127.0.0.1","--port","0"], {
    env: { ...process.env, FIREBASE_PROJECT_ID: projectId, NEXT_TELEMETRY_DISABLED:"1" }, stdio:["ignore","pipe","inherit"] });
  for await (const line of createInterface({ input: server.stdout })) {
    const found = line.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (found) { origin = found[0]; break; }
  }
  assert.ok(origin, "Chạy npm run build trước.");
  for (const who of ["a","b","c","admin"]) {
    const email = prefix + "-" + who + "@example.test";
    const created = await identity("signUp", { email, password:pass, returnSecureToken:true });
    assert.equal(created.status,200, JSON.stringify(created.data.error));
    users[who] = { uid: created.data.localId, token:created.data.idToken, email };
    // These fixtures exercise private operations. Complete the normal verification
    // exchange using the local test inbox. Leave the admin unverified on purpose.
    if (who !== "admin") {
      const sent = await identity("sendOobCode", { requestType:"VERIFY_EMAIL", idToken:users[who].token });
      assert.equal(sent.status, 200);
      const inbox = await fetch(authHost + "/emulator/v1/projects/" + projectId + "/oobCodes");
      const mail = (await inbox.json()).oobCodes.find((entry) => entry.email === email);
      assert.ok(mail?.oobCode, "Thiếu liên kết xác minh trong hộp thư kiểm thử.");
      assert.equal((await identity("update", { oobCode:mail.oobCode })).status, 200);
      const signedIn = await identity("signInWithPassword", { email, password:pass, returnSecureToken:true });
      assert.equal(signedIn.status, 200);
      users[who].token = signedIn.data.idToken;
    }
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

test("FR-27–33 · đối chiếu checkout, retry, bản chụp, thanh toán mô phỏng và hủy hoàn tài nguyên", async () => {
  const couponCode = ("QA" + prefix.replace(/[^a-z0-9]/gi, "")).toUpperCase().slice(0, 20);
  const productId = prefix + "-checkout";
  const variantId = productId + "-sku";
  await seedOrderCatalog({ productId, variantId, stock: 2, couponCode });
  const cartRevision = await addCartLine(users.b.uid, productId, variantId, 2);
  const quote = await call("/api/checkout/quote", users.b.token, "POST", { cartRevision, couponCode });
  assert.equal(quote.subtotal, 400000);
  assert.equal(quote.discount, 40000);
  assert.equal(quote.shippingFee, 25000);
  assert.equal(quote.grandTotal, 385000);

  const requestId = randomUUID();
  const body = checkoutPayload(quote, "COD", couponCode);
  await call("/api/orders", users.b.token, "POST", {
    requestId, ...body, shipTo: { ...body.shipTo, phone: "123" },
  }, 400);
  await call("/api/orders", users.b.token, "POST", {
    requestId, ...body, expected: { ...body.expected, items: [null] },
  }, 400);
  const created = await call("/api/orders", users.b.token, "POST", { requestId, ...body }, 201);
  const replay = await call("/api/orders", users.b.token, "POST", { requestId, ...body }, 200);
  assert.equal(replay.orderId, created.orderId);
  const keyStatus = await call("/api/me/checkout-requests/" + requestId, users.b.token);
  assert.equal(keyStatus.orderId, created.orderId);
  assert.equal(keyStatus.key, requestId);
  await call("/api/me/checkout-requests/" + requestId, users.c.token, "GET", null, 404);
  await call("/api/me/checkout-requests/" + randomUUID(), users.b.token, "GET", null, 404);
  await call("/api/me/checkout-requests/invalid", users.b.token, "GET", null, 400);
  const changedAddress = { ...body, shipTo: { ...body.shipTo, address: "Địa chỉ khác sau khi xem" } };
  const reused = await call("/api/orders", users.b.token, "POST", { requestId, ...changedAddress }, 409);
  assert.equal(reused.error.code, "KEY_REUSED");

  const detail = await call("/api/orders/" + created.orderId, users.b.token);
  assert.equal(detail.orderStatus, "PENDING");
  assert.equal(detail.paymentStatus, "COD_DUE");
  assert.equal(detail.shipTo.address, body.shipTo.address);
  assert.equal(detail.items[0].productName, "Áo kiểm thử đặt đơn");
  assert.equal(detail.items[0].unitPrice, 200000);
  assert.equal(detail.items[0].lineTotal, 400000);
  assert.ok(detail.createdAt);
  assert.ok((await call("/api/orders", users.b.token)).items.some((order) => order.id === created.orderId && order.createdAt));
  const productPath = "/api/admin/products/" + productId;
  const originalProduct = await call(productPath, users.admin.token);
  await call(productPath, users.admin.token, "PATCH", {
    expectedRevision: originalProduct.revision, name: "Áo đã đổi tên", priceVnd: 250000,
  });
  const changedProduct = await call(productPath, users.admin.token);
  await call(productPath, users.admin.token, "PATCH", {
    expectedRevision: changedProduct.revision, status: "HIDDEN",
  });
  assert.equal((await fetch(origin + "/api/products/" + productId)).status, 404);
  const searchedOrder = await call("/api/admin/orders?orderCode=" + created.orderId, users.admin.token);
  assert.equal(searchedOrder.items[0].id, created.orderId);
  assert.ok((await call("/api/admin/orders?status=PENDING", users.admin.token)).items.some((order) => order.id === created.orderId));
  const adminSnapshot = await call("/api/admin/orders/" + created.orderId, users.admin.token);
  assert.equal(adminSnapshot.items[0].productName, "Áo kiểm thử đặt đơn");
  assert.equal(adminSnapshot.items[0].unitPrice, 200000);
  const historyAfterProductEdit = await call("/api/orders/" + created.orderId, users.b.token);
  assert.equal(historyAfterProductEdit.items[0].productName, "Áo kiểm thử đặt đơn");
  assert.equal(historyAfterProductEdit.items[0].unitPrice, 200000);
  assert.equal(historyAfterProductEdit.shipTo.address, body.shipTo.address);
  assert.equal((await db.doc("variants/" + variantId).get()).get("stock"), 0);
  assert.equal((await db.doc("coupons/" + couponCode).get()).get("usedCount"), 1);
  assert.equal((await db.doc("users/" + users.b.uid + "/cart/" + variantId).get()).exists, false);
  assert.equal((await db.doc("orders/" + created.orderId).collection("events").get()).size, 1);

  const variantRef = db.doc("variants/" + variantId);
  const variantBeforeDelete = await variantRef.get();
  await variantRef.delete();
  const cancelRequest = { actionId: randomUUID(), expectedStatus: "PENDING" };
  const missingSku = await call("/api/orders/" + created.orderId + "/cancel", users.b.token, "POST", cancelRequest, 409);
  assert.equal(missingSku.error.code, "INVENTORY_MISSING");
  assert.equal((await db.doc("orders/" + created.orderId).get()).get("orderStatus"), "PENDING");
  assert.equal((await db.doc("coupons/" + couponCode).get()).get("usedCount"), 1);
  await variantRef.set(variantBeforeDelete.data());
  await variantRef.update({ active: false });
  await db.doc("coupons/" + couponCode).update({ endsAt: Timestamp.fromMillis(Date.now() - 1000) });
  const cancelled = await call("/api/orders/" + created.orderId + "/cancel", users.b.token, "POST", cancelRequest);
  assert.equal(cancelled.orderStatus, "CANCELLED");
  assert.equal(cancelled.paymentStatus, "VOID");
  const replayedCancel = await call("/api/orders/" + created.orderId + "/cancel", users.b.token, "POST", cancelRequest);
  assert.equal(replayedCancel.orderStatus, "CANCELLED");
  await call("/api/orders/" + created.orderId + "/cancel", users.b.token, "POST", {
    ...cancelRequest, reason: "Nội dung khác",
  }, 409);
  await call("/api/orders/" + created.orderId + "/cancel", users.b.token, "POST", {
    actionId: randomUUID(), expectedStatus: "PENDING",
  }, 409);
  assert.equal((await db.doc("variants/" + variantId).get()).get("stock"), 2);
  assert.equal((await db.doc("coupons/" + couponCode).get()).get("usedCount"), 0);
  assert.equal((await db.doc("orders/" + created.orderId).collection("events").get()).size, 2);

  const bankProduct = prefix + "-bank";
  const bankVariant = bankProduct + "-sku";
  await seedOrderCatalog({ productId: bankProduct, variantId: bankVariant, stock: 1 });
  const bankRevision = await addCartLine(users.c.uid, bankProduct, bankVariant, 1);
  const bankQuote = await call("/api/checkout/quote", users.c.token, "POST", { cartRevision: bankRevision });
  const bankBody = checkoutPayload(bankQuote, "BANK_SIM");
  const bankOrder = await call("/api/orders", users.c.token, "POST", { requestId: randomUUID(), ...bankBody }, 201);
  const bankDetail = await call("/api/orders/" + bankOrder.orderId, users.c.token);
  assert.match(bankDetail.paymentRef, new RegExp("^DEMO-" + bankOrder.orderId + "$"));
  assert.equal(bankDetail.paymentStatus, "SIM_PENDING");
  const bankActionPath = "/api/admin/orders/" + bankOrder.orderId + "/actions";
  const confirmBank = { actionId: randomUUID(), action: "CONFIRM_BANK_SIM", expectedStatus: "PENDING" };
  await call(bankActionPath, users.c.token, "POST", confirmBank, 403);
  await call(bankActionPath, users.admin.token, "POST", confirmBank);
  const confirmedBank = await call("/api/orders/" + bankOrder.orderId, users.c.token);
  assert.equal(confirmedBank.orderStatus, "CONFIRMED");
  assert.equal(confirmedBank.paymentStatus, "SIM_PAID");
  await call("/api/orders/" + bankOrder.orderId + "/cancel", users.c.token, "POST", {
    actionId: randomUUID(), expectedStatus: "PENDING",
  }, 409);
});

test("FR-28 · tranh SKU cuối và lượt mã cuối chỉ tạo một đơn, giỏ bên thua còn nguyên", async () => {
  const productId = prefix + "-race";
  const variantId = productId + "-sku";
  await seedOrderCatalog({ productId, variantId, stock: 1 });
  const revisions = await Promise.all([users.b, users.c].map((user) =>
    addCartLine(user.uid, productId, variantId, 1)));
  const quotes = await Promise.all([users.b, users.c].map((user, index) =>
    call("/api/checkout/quote", user.token, "POST", { cartRevision: revisions[index] })));
  const attempts = await Promise.all([users.b, users.c].map(async (user, index) => {
    const response = await fetch(origin + "/api/orders", {
      method: "POST",
      headers: { Authorization: "Bearer " + user.token, "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: randomUUID(), ...checkoutPayload(quotes[index], "COD") }),
    });
    return { uid: user.uid, status: response.status, data: await response.json() };
  }));
  assert.deepEqual(attempts.map((attempt) => attempt.status).sort(), [201, 409]);
  const winner = attempts.find((attempt) => attempt.status === 201);
  const loser = attempts.find((attempt) => attempt.status === 409);
  assert.equal(loser.data.error.code, "STOCK_CHANGED");
  assert.equal((await db.doc("variants/" + variantId).get()).get("stock"), 0);
  assert.equal((await db.doc("orders/" + winner.data.orderId).get()).exists, true);
  assert.equal((await db.doc("users/" + winner.uid + "/cart/" + variantId).get()).exists, false);
  assert.equal((await db.doc("users/" + loser.uid + "/cart/" + variantId).get()).exists, true);

  const couponProduct = prefix + "-coupon-race";
  const couponVariant = couponProduct + "-sku";
  const couponCode = ("RACE" + prefix.replace(/[^a-z0-9]/gi, "")).toUpperCase().slice(0, 20);
  await seedOrderCatalog({ productId: couponProduct, variantId: couponVariant, stock: 2, couponCode, maxUses: 1 });
  const baseRevisions = await Promise.all([users.b, users.c].map((user) => clearCartAndBumpRevision(user.uid)));
  const couponRevisions = await Promise.all([users.b, users.c].map((user, index) =>
    addCartLine(user.uid, couponProduct, couponVariant, 1).then(() => baseRevisions[index] + 1)));
  const couponQuotes = await Promise.all([users.b, users.c].map((user, index) =>
    call("/api/checkout/quote", user.token, "POST", {
      cartRevision: couponRevisions[index], couponCode,
    })));
  const couponAttempts = await Promise.all([users.b, users.c].map(async (user, index) => {
    const response = await fetch(origin + "/api/orders", {
      method: "POST",
      headers: { Authorization: "Bearer " + user.token, "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: randomUUID(), ...checkoutPayload(couponQuotes[index], "COD", couponCode),
      }),
    });
    return { uid: user.uid, status: response.status, data: await response.json() };
  }));
  assert.deepEqual(couponAttempts.map((attempt) => attempt.status).sort(), [201, 422]);
  const couponWinner = couponAttempts.find((attempt) => attempt.status === 201);
  const couponLoser = couponAttempts.find((attempt) => attempt.status === 422);
  assert.equal(couponLoser.data.error.code, "COUPON_INVALID");
  assert.equal((await db.doc("variants/" + couponVariant).get()).get("stock"), 1);
  assert.equal((await db.doc("coupons/" + couponCode).get()).get("usedCount"), 1);
  assert.equal((await db.doc("users/" + couponWinner.uid + "/cart/" + couponVariant).get()).exists, false);
  assert.equal((await db.doc("users/" + couponLoser.uid + "/cart/" + couponVariant).get()).exists, true);
});

test("FR-42–45 · quản lý trạng thái đơn, hoàn kho và điều chỉnh tồn idempotent", async () => {
  const { a, b, admin } = users;
  const variantId = prefix + "-order-stock";
  const couponCode = ("QA" + prefix.replace(/[^a-z0-9]/gi, "")).toUpperCase().slice(0, 20);
  const stockRef = db.doc("variants/" + variantId);
  const couponRef = db.doc("coupons/" + couponCode);
  await stockRef.set({ stock: 8, active: false, productId: prefix, size: "M", colorCode: "den" });
  await couponRef.set({ usedCount: 1, active: true });

  const completedId = prefix + "-managed-cod";
  await db.doc("orders/" + completedId).set({
    uid: a.uid, orderCode: completedId, orderStatus: "PENDING", paymentMethod: "COD", paymentStatus: "COD_DUE",
    grandTotal: 225000, subtotal: 200000, discount: 0, shippingFee: 25000, createdAt: Timestamp.now(),
    shipTo: { recipientName: "Người nhận thử", phone: "0900000001", address: "Địa chỉ kiểm thử đơn hàng" },
    items: [{ variantId, quantity: 1, unitPrice: 200000, lineTotal: 200000 }],
  });
  await call("/api/admin/orders", b.token, "GET", null, 403);
  const pending = await call("/api/admin/orders?status=PENDING", admin.token);
  assert.ok(pending.items.some((item) => item.id === completedId));
  assert.equal((await call("/api/admin/orders?orderCode=" + completedId, admin.token)).items[0].id, completedId);
  const detail = await call("/api/admin/orders/" + completedId, admin.token);
  assert.equal(detail.shipTo.recipientName, "Người nhận thử");
  assert.equal(detail.items[0].variantId, variantId);
  assert.equal(detail.items[0].unitPrice, 200000);
  assert.equal(detail.items[0].lineTotal, 200000);

  const actionPath = "/api/admin/orders/" + completedId + "/actions";
  await call(actionPath, admin.token, "POST", {
    actionId: randomUUID(), action: "START_SHIPPING", expectedStatus: "PENDING",
  }, 409);
  const confirm = { actionId: randomUUID(), action: "CONFIRM_COD", expectedStatus: "PENDING" };
  assert.equal((await call(actionPath, admin.token, "POST", confirm)).orderStatus, "CONFIRMED");
  assert.equal((await call(actionPath, admin.token, "POST", confirm)).replayed, true);
  await call(actionPath, admin.token, "POST", { ...confirm, actionId: randomUUID() }, 409);
  await call(actionPath, admin.token, "POST", {
    actionId: randomUUID(), action: "START_SHIPPING", expectedStatus: "CONFIRMED",
  });
  await call(actionPath, admin.token, "POST", {
    actionId: randomUUID(), action: "COMPLETE", expectedStatus: "SHIPPING",
  });
  assert.equal((await db.doc("orders/" + completedId).get()).get("paymentStatus"), "COD_COLLECTED");
  await call(actionPath, admin.token, "POST", {
    actionId: randomUUID(), action: "CANCEL", expectedStatus: "COMPLETED", reason: "Khách yêu cầu hủy",
  }, 409);
  assert.ok((await call("/api/admin/orders?status=COMPLETED", admin.token)).items.some((item) => item.id === completedId));
  assert.ok(!(await call("/api/admin/orders?status=SHIPPING", admin.token)).items.some((item) => item.id === completedId));

  const cancelledId = prefix + "-managed-cancel";
  await db.doc("orders/" + cancelledId).set({
    uid: a.uid, orderCode: cancelledId, orderStatus: "PENDING", paymentMethod: "BANK_SIM", paymentStatus: "SIM_PENDING",
    grandTotal: 225000, subtotal: 200000, discount: 0, shippingFee: 25000, createdAt: Timestamp.now(),
    shipTo: { recipientName: "Người nhận thử", phone: "0900000001", address: "Địa chỉ kiểm thử đơn hàng" },
    items: [{ variantId, quantity: 2, unitPrice: 200000, lineTotal: 400000 }], couponSnapshot: { code: couponCode },
  });
  const cancelPath = "/api/admin/orders/" + cancelledId + "/actions";
  await call(cancelPath, admin.token, "POST", {
    actionId: randomUUID(), action: "CONFIRM_BANK_SIM", expectedStatus: "PENDING",
  });
  const cancel = { actionId: randomUUID(), action: "CANCEL", expectedStatus: "CONFIRMED", reason: "Khách yêu cầu hủy" };
  await call(cancelPath, admin.token, "POST", cancel);
  await call(cancelPath, admin.token, "POST", cancel);
  assert.equal((await db.doc("orders/" + cancelledId).get()).get("paymentStatus"), "VOID");
  const cancelledEvents = await db.doc("orders/" + cancelledId).collection("events").get();
  assert.equal(cancelledEvents.size, 2);
  assert.ok(cancelledEvents.docs.some((event) =>
    event.get("action") === "CANCEL" && event.get("fromPaymentStatus") === "SIM_PAID" && event.get("toPaymentStatus") === "VOID"));
  assert.equal((await stockRef.get()).get("stock"), 10);
  assert.equal((await couponRef.get()).get("usedCount"), 0);

  const pendingCancelVariant = prefix + "-pending-cancel-stock";
  await db.doc("variants/" + pendingCancelVariant).set({ stock: 1, active: false });
  const pendingCancelId = prefix + "-managed-pending-cancel";
  await db.doc("orders/" + pendingCancelId).set({
    uid: a.uid, orderCode: pendingCancelId, orderStatus: "PENDING", paymentMethod: "COD", paymentStatus: "COD_DUE",
    grandTotal: 225000, subtotal: 200000, discount: 0, shippingFee: 25000, createdAt: Timestamp.now(),
    items: [{ variantId: pendingCancelVariant, quantity: 1, unitPrice: 200000, lineTotal: 200000 }],
  });
  await call("/api/admin/orders/" + pendingCancelId + "/actions", admin.token, "POST", {
    actionId: randomUUID(), action: "CANCEL", expectedStatus: "PENDING", reason: "Khách yêu cầu hủy",
  });
  assert.equal((await db.doc("orders/" + pendingCancelId).get()).get("orderStatus"), "CANCELLED");
  assert.equal((await db.doc("variants/" + pendingCancelVariant).get()).get("stock"), 2);

  const adjustment = { adjustmentId: randomUUID(), delta: 3, reason: "Kiểm đếm nhập thêm" };
  const adjustmentPath = "/api/admin/variants/" + variantId + "/adjust";
  await call(adjustmentPath, b.token, "POST", adjustment, 403);
  const adjusted = await call(adjustmentPath, admin.token, "POST", adjustment);
  assert.equal(adjusted.stockBefore, 10);
  assert.equal(adjusted.stockAfter, 13);
  const replayedAdjustment = await call(adjustmentPath, admin.token, "POST", adjustment);
  assert.equal(replayedAdjustment.replayed, true);
  assert.equal(replayedAdjustment.stockBefore, 10);
  assert.equal(replayedAdjustment.stockAfter, 13);
  await call(adjustmentPath, admin.token, "POST", { ...adjustment, delta: 4 }, 409);
  await call(adjustmentPath, admin.token, "POST", {
    adjustmentId: randomUUID(), delta: -20, reason: "Xuất vượt tồn kho",
  }, 422);
  assert.equal((await stockRef.get()).get("stock"), 13);
  const adjustmentEvent = await db.doc("adminEvents/" + adjustment.adjustmentId).get();
  assert.equal(adjustmentEvent.get("actorUid"), admin.uid);
  assert.equal(adjustmentEvent.get("targetId"), variantId);
  assert.equal(adjustmentEvent.get("delta"), 3);
  assert.equal(adjustmentEvent.get("beforeStock"), 10);
  assert.equal(adjustmentEvent.get("afterStock"), 13);
  assert.equal(adjustmentEvent.get("reason"), adjustment.reason);
  assert.ok(adjustmentEvent.get("createdAt").toMillis());
  const lowStockRef = db.doc("variants/" + prefix + "-low-stock");
  await lowStockRef.set({ stock: 1 });
  await call("/api/admin/variants/" + lowStockRef.id + "/adjust", admin.token, "POST", {
    adjustmentId: randomUUID(), delta: -2, reason: "Xuất vượt tồn thực tế",
  }, 422);
  assert.equal((await lowStockRef.get()).get("stock"), 1);

  const racedId = prefix + "-managed-race";
  await db.doc("orders/" + racedId).set({
    uid: a.uid, orderCode: racedId, orderStatus: "CONFIRMED", paymentMethod: "COD", paymentStatus: "COD_DUE",
    grandTotal: 225000, subtotal: 200000, discount: 0, shippingFee: 25000, createdAt: Timestamp.now(),
    shipTo: { recipientName: "Người nhận thử", phone: "0900000001", address: "Địa chỉ kiểm thử đơn hàng" },
    items: [{ variantId, quantity: 1, unitPrice: 200000, lineTotal: 200000 }],
  });
  const racePath = "/api/admin/orders/" + racedId + "/actions";
  const raceActions = [
    { actionId: randomUUID(), action: "CANCEL", expectedStatus: "CONFIRMED", reason: "Khách yêu cầu hủy" },
    { actionId: randomUUID(), action: "START_SHIPPING", expectedStatus: "CONFIRMED" },
  ];
  const raceResults = await Promise.all(raceActions.map(async (action) => {
    const response = await fetch(origin + racePath, {
      method: "POST",
      headers: { Authorization: "Bearer " + admin.token, "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    return { status: response.status, data: await response.json() };
  }));
  assert.deepEqual(raceResults.map((result) => result.status).sort(), [200, 409]);
  const racedOrder = await db.doc("orders/" + racedId).get();
  assert.ok(["CANCELLED", "SHIPPING"].includes(racedOrder.get("orderStatus")));
  assert.equal((await db.doc("orders/" + racedId).collection("events").get()).size, 1);
  assert.equal((await stockRef.get()).get("stock"), racedOrder.get("orderStatus") === "CANCELLED" ? 14 : 13);
  await call(racePath, admin.token, "POST", {
    actionId: randomUUID(), action: "CANCEL", expectedStatus: "SHIPPING", reason: "Khách yêu cầu hủy",
  }, 409);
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

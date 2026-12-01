import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { catalogDb } from "./firebase-admin.js";
import { getProduct } from "./catalog/index.js";

function readRevision(profile) {
  if (!profile.exists) return { ok: false, message: "Tài khoản chưa có hồ sơ mua sắm." };
  if (profile.get("status") !== "ACTIVE") return { ok: false, message: "Tài khoản hiện không thể thêm vào giỏ." };
  return { ok: true, revision: profile.get("cartRevision") ?? 0 };
}

export async function getCartRevision(uid) {
  return readRevision(await catalogDb().collection("users").doc(uid).get());
}

// A repeated confirmation with the same revision can add the SKU only once.
export async function addProductToCart(uid, slug, variantId, expectedRevision, seenStock) {
  if (typeof slug !== "string" || typeof variantId !== "string" || !variantId || variantId.includes("/") ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || !Number.isSafeInteger(seenStock) || seenStock < 1) {
    return { ok: false, message: "Lựa chọn thêm giỏ không hợp lệ." };
  }
  const db = catalogDb();
  const profile = db.collection("users").doc(uid);
  return db.runTransaction(async (tx) => {
    const state = readRevision(await tx.get(profile));
    if (!state.ok) return state;
    const cart = profile.collection("cart");
    if (state.revision !== expectedRevision) {
      const line = await tx.get(cart.doc(variantId));
      return { ok: false, code: "CART_CHANGED",
        message: `Giỏ đã thay đổi. Hiện có ${line.data()?.quantity ?? 0} chiếc loại này trong giỏ.` };
    }
    const product = await getProduct(slug, tx);
    const sku = product?.variants.find((v) => v.id === variantId);
    if (!sku || sku.stock < 1) return {
      ok: false, code: "UNAVAILABLE", message: "Lựa chọn này đã ngừng bán hoặc hết hàng. Vui lòng chọn lại.",
    };
    if (sku.stock !== seenStock) return {
      ok: false, code: "STOCK_CHANGED", message: `Tồn kho vừa thay đổi. Hiện còn ${sku.stock} chiếc. Vui lòng xác nhận lại.`,
    };
    const lines = await tx.get(cart.select("quantity").limit(21));
    const existing = lines.docs.find((doc) => doc.id === sku.id);
    if (!existing && lines.size >= 20) return { ok: false, message: "Giỏ hàng đã đủ 20 biến thể." };
    const quantity = (existing?.get("quantity") ?? 0) + 1;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 || quantity > sku.stock) {
      return { ok: false, code: "LIMIT", message: `Giỏ đang có ${existing?.get("quantity") ?? 0} chiếc. Mẫu này còn ${sku.stock} chiếc, mỗi dòng được tối đa 10 chiếc.` };
    }
    const updatedAt = FieldValue.serverTimestamp();
    tx.set(cart.doc(sku.id), { variantId: sku.id, productId: product.id, quantity, priceSeenVnd: product.priceVnd, updatedAt });
    tx.update(profile, { cartRevision: state.revision + 1, updatedAt });
    return { ok: true, quantity };
  });
}

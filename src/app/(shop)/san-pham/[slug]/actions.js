"use server";

import { verifyIdentity, withAccount } from "@/lib/server/accounts";
import { Problem } from "@/lib/account-fields.mjs";
import { addProductToCart, getCartRevision } from "@/lib/server/product-cart";

async function asCustomer(token, operation) {
  try {
    const identity = await verifyIdentity(token);
    await withAccount(identity, false, () => true);
    return await operation(identity.uid);
  } catch (error) {
    if (error instanceof Problem) return { ok: false, code: error.code, message: error.message };
    if (typeof error.code === "string" && error.code.startsWith("auth/")) {
      return { ok: false, code: "AUTH_REQUIRED", message: "Vui lòng đăng nhập lại để thêm sản phẩm." };
    }
    return { ok: false, code: "RETRY", message: "Chưa thể xác nhận với cửa hàng. Vui lòng thử lại." };
  }
}

export async function prepareCartAddition(token) {
  return asCustomer(token, getCartRevision);
}

export async function confirmCartAddition(token, slug, variantId, revision, seenStock) {
  return asCustomer(token, (uid) => addProductToCart(uid, slug, variantId, revision, seenStock));
}

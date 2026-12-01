"use server";

import { getAuth } from "firebase-admin/auth";
import { catalogApp } from "@/lib/server/firebase-admin";
import { addProductToCart, getCartRevision } from "@/lib/server/product-cart";

async function asCustomer(token, operation) {
  try {
    const { uid } = await getAuth(catalogApp()).verifyIdToken(token, true);
    return await operation(uid);
  } catch (error) {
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

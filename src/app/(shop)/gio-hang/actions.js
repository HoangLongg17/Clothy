"use server";

import { getCartItems, updateCartItemQuantity, removeCartItem } from "@/lib/server/product-cart";

export async function getCartItemsAction(uid) {
  const { items } = await getCartItems(uid);
  return {
    items: (items ?? []).map((it) => ({
      id: it.id,
      variantId: it.variantId,
      productId: it.productId,
      quantity: it.quantity,
      priceSeenVnd: it.priceSeenVnd,
      updatedAt:
        typeof it.updatedAt?.toDate === "function"
          ? it.updatedAt.toDate().toISOString()
          : it.updatedAt ?? null,
      product: it.product
        ? {
            id: it.product.id,
            slug: it.product.slug ?? null,
            name: it.product.name,
            priceVnd: it.product.priceVnd,
            image: it.product.image ?? null,
          }
        : null,
      variant: it.variant
        ? {
            id: it.variant.id,
            size: it.variant.size ?? "",
            color: it.variant.color ?? "",
            colorName: it.variant.colorName ?? "",
            stock: it.variant.stock ?? 0,
            priceVnd: it.variant.priceVnd ?? null,
          }
        : null,
    })),
  };
}

export async function updateCartItemQuantityAction(uid, variantId, quantity) {
  const res = await updateCartItemQuantity(uid, variantId, quantity);
  return JSON.parse(JSON.stringify(res ?? { ok: true }));
}

export async function removeCartItemAction(uid, variantId) {
  const res = await removeCartItem(uid, variantId);
  return JSON.parse(JSON.stringify(res ?? { ok: true }));
}
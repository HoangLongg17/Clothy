import { accountRoute } from "@/lib/server/private-http";
import { withAccount } from "@/lib/server/accounts";
import { getCartItems } from "@/lib/server/product-cart";

export async function GET(request) {
  return accountRoute(request, false, async (ctx) => {
    const { items } = await getCartItems(ctx.identity.uid);
    return {
      items: items.map((it) => ({
        id: it.id,
        variantId: it.variantId,
        productId: it.productId,
        quantity: it.quantity,
        priceSeenVnd: it.priceSeenVnd,
        product: it.product
          ? {
              id: it.product.id,
              name: it.product.name,
              priceVnd: it.product.priceVnd,
              image: it.product.image,
            }
          : null,
        variant: it.variant,
      })),
    };
  });
}
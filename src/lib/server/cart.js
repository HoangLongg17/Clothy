// src/lib/server/cart.js
import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { catalogDb } from "./firebase-admin.js";
import { Problem } from "@/lib/account-fields.mjs";
import { MAX_CART_LINES, MAX_ITEM_QUANTITY, SHIPPING_FEE_VND } from "@/lib/pricing.mjs";

function parseRevision(raw) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0) {
    throw new Problem(400, "INVALID_FIELD", "Phiên bản giỏ hàng không hợp lệ.", "cartRevision");
  }
  return num;
}

export async function getCart(uid) {
  const db = catalogDb();
  const userRef = db.doc(`users/${uid}`);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new Problem(404, "NOT_FOUND", "Không tìm thấy hồ sơ khách hàng.");
  }

  const userData = userSnap.data();
  const cartRevision = Number(userData.cartRevision || 0);
  const cartSnap = await userRef.collection("cart").get();

  if (cartSnap.empty) {
    return {
      cartRevision,
      items: [],
      hasIssues: false,
      subtotal: 0,
      shippingFee: 0,
      grandTotal: 0,
    };
  }

  const rawLines = cartSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const variantIds = [...new Set(rawLines.map((l) => l.variantId || l.id))];
  const productIds = [...new Set(rawLines.map((l) => l.productId).filter(Boolean))];

  const [variantSnaps, productSnaps] = await Promise.all([
    variantIds.length ? db.getAll(...variantIds.map((id) => db.doc(`variants/${id}`))) : [],
    productIds.length ? db.getAll(...productIds.map((id) => db.doc(`products/${id}`))) : [],
  ]);

  const variantMap = new Map(variantSnaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));
  const productMap = new Map(productSnaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));

  const brandIds = [...new Set([...productMap.values()].map((p) => p.brandId).filter(Boolean))];
  const categoryIds = [...new Set([...productMap.values()].map((p) => p.categoryId).filter(Boolean))];

  const [brandSnaps, categorySnaps] = await Promise.all([
    brandIds.length ? db.getAll(...brandIds.map((id) => db.doc(`brands/${id}`))) : [],
    categoryIds.length ? db.getAll(...categoryIds.map((id) => db.doc(`categories/${id}`))) : [],
  ]);

  const activeBrands = new Set(brandSnaps.filter((s) => s.exists && s.data().active).map((s) => s.id));
  const activeCategories = new Set(categorySnaps.filter((s) => s.exists && s.data().active).map((s) => s.id));

  const items = [];
  let subtotal = 0;
  let hasIssues = false;

  for (const line of rawLines) {
    const variantId = line.variantId || line.id;
    const variant = variantMap.get(variantId);
    const product = productMap.get(line.productId || variant?.productId);

    const productAvailable =
      Boolean(product) &&
      product.status === "ACTIVE" &&
      activeBrands.has(product.brandId) &&
      activeCategories.has(product.categoryId);

    const variantAvailable = Boolean(variant) && variant.active === true;
    const stock = variantAvailable ? Number(variant.stock || 0) : 0;
    const unitPrice = product ? Number(product.priceVnd || 0) : Number(line.priceSeenVnd || 0);
    const quantity = Number(line.quantity || 1);
    const priceSeenVnd = Number(line.priceSeenVnd ?? unitPrice);

    const issues = [];
    if (!productAvailable || !variantAvailable) {
      issues.push({
        code: "UNAVAILABLE",
        message: "Sản phẩm hoặc phân loại này đã ngừng kinh doanh. Vui lòng xóa khỏi giỏ.",
      });
    } else if (stock === 0) {
      issues.push({
        code: "OUT_OF_STOCK",
        message: "Biến thể này hiện đã hết hàng. Vui lòng xóa khỏi giỏ.",
      });
    } else if (quantity > stock) {
      issues.push({
        code: "INSUFFICIENT_STOCK",
        message: `Chỉ còn ${stock} chiếc trong kho (giỏ đang chọn ${quantity}). Vui lòng giảm số lượng.`,
      });
    }

    if (productAvailable && variantAvailable && priceSeenVnd !== unitPrice) {
      issues.push({
        code: "PRICE_CHANGED",
        message: `Giá sản phẩm đã thay đổi từ ${priceSeenVnd.toLocaleString("vi-VN")} ₫ thành ${unitPrice.toLocaleString("vi-VN")} ₫.`,
      });
    }

    if (issues.length > 0) hasIssues = true;

    const lineTotal = unitPrice * quantity;
    subtotal += lineTotal;

    const firstImg = Array.isArray(product?.images) && product.images[0] ? product.images[0] : null;

    items.push({
      variantId,
      productId: variant?.productId || line.productId,
      productName: product?.name || "Sản phẩm không khả dụng",
      size: variant?.size || "",
      colorCode: variant?.colorCode || "",
      colorName: variant?.colorName || "",
      image: firstImg
        ? { file: firstImg.file || firstImg.fileName || "ao-thun-co-tron-v1.jpg", alt: firstImg.alt || product?.name || "" }
        : { file: "ao-thun-co-tron-v1.jpg", alt: "" },
      unitPrice,
      priceSeenVnd,
      quantity,
      lineTotal,
      stock,
      available: productAvailable && variantAvailable && stock > 0,
      issues,
    });
  }

  items.sort((a, b) => a.variantId.localeCompare(b.variantId));

  return {
    cartRevision,
    items,
    hasIssues,
    subtotal,
    shippingFee: items.length > 0 ? SHIPPING_FEE_VND : 0,
    grandTotal: items.length > 0 ? subtotal + SHIPPING_FEE_VND : 0,
  };
}

export async function updateCartLine(uid, variantId, { quantity, cartRevision }) {
  if (!variantId || typeof variantId !== "string" || variantId.includes("/")) {
    throw new Problem(400, "INVALID_FIELD", "Mã biến thể không hợp lệ.", "variantId");
  }
  const expectedRev = parseRevision(cartRevision);
  const targetQty = Number(quantity);
  if (!Number.isInteger(targetQty) || targetQty < 1 || targetQty > MAX_ITEM_QUANTITY) {
    throw new Problem(
      400,
      "INVALID_FIELD",
      `Số lượng mỗi biến thể phải là số nguyên từ 1 đến ${MAX_ITEM_QUANTITY}.`,
      "quantity"
    );
  }

  const db = catalogDb();
  const userRef = db.doc(`users/${uid}`);
  const variantRef = db.doc(`variants/${variantId}`);
  const lineRef = userRef.collection("cart").doc(variantId);

  await db.runTransaction(async (tx) => {
    const [userSnap, variantSnap, lineSnap, allLinesSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(variantRef),
      tx.get(lineRef),
      tx.get(userRef.collection("cart")),
    ]);

    if (!userSnap.exists) throw new Problem(404, "NOT_FOUND", "Không tìm thấy hồ sơ khách hàng.");
    const userData = userSnap.data();
    if (userData.status === "LOCKED") {
      throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa.");
    }
    const currentRev = Number(userData.cartRevision || 0);
    if (currentRev !== expectedRev) {
      throw new Problem(409, "CART_CHANGED", "Giỏ hàng đã được cập nhật ở phiên khác. Đang tải lại dữ liệu mới.");
    }

    if (!variantSnap.exists || !variantSnap.data().active) {
      throw new Problem(409, "UNAVAILABLE", "Phân loại sản phẩm này hiện không còn bán.");
    }

    const variant = variantSnap.data();
    const productSnap = await tx.get(db.doc(`products/${variant.productId}`));
    if (!productSnap.exists || productSnap.data().status !== "ACTIVE") {
      throw new Problem(409, "UNAVAILABLE", "Sản phẩm này hiện không còn công bố.");
    }

    const product = productSnap.data();
    const [brandSnap, categorySnap] = await Promise.all([
      tx.get(db.doc(`brands/${product.brandId}`)),
      tx.get(db.doc(`categories/${product.categoryId}`)),
    ]);
    if (!brandSnap.exists || !brandSnap.data().active || !categorySnap.exists || !categorySnap.data().active) {
      throw new Problem(409, "UNAVAILABLE", "Danh mục hoặc thương hiệu của sản phẩm đã ngừng hoạt động.");
    }

    if (!lineSnap.exists && allLinesSnap.size >= MAX_CART_LINES) {
      throw new Problem(422, "CART_LIMIT", `Giỏ hàng chỉ chứa tối đa ${MAX_CART_LINES} phân loại sản phẩm.`);
    }

    const stock = Number(variant.stock || 0);
    if (stock <= 0) {
      throw new Problem(409, "OUT_OF_STOCK", "Biến thể này vừa hết hàng.");
    }
    if (targetQty > stock) {
      throw new Problem(409, "STOCK_CHANGED", `Kho chỉ còn ${stock} chiếc cho phân loại này.`);
    }

    const now = FieldValue.serverTimestamp();
    tx.set(lineRef, {
      variantId,
      productId: variant.productId,
      quantity: targetQty,
      priceSeenVnd: Number(product.priceVnd),
      updatedAt: now,
    });
    tx.update(userRef, {
      cartRevision: currentRev + 1,
      updatedAt: now,
    });
  });

  return getCart(uid);
}

export async function removeCartLine(uid, variantId, { cartRevision }) {
  if (!variantId || typeof variantId !== "string" || variantId.includes("/")) {
    throw new Problem(400, "INVALID_FIELD", "Mã biến thể không hợp lệ.", "variantId");
  }
  const expectedRev = parseRevision(cartRevision);
  const db = catalogDb();
  const userRef = db.doc(`users/${uid}`);
  const lineRef = userRef.collection("cart").doc(variantId);

  await db.runTransaction(async (tx) => {
    const [userSnap, lineSnap] = await Promise.all([tx.get(userRef), tx.get(lineRef)]);
    if (!userSnap.exists) throw new Problem(404, "NOT_FOUND", "Không tìm thấy hồ sơ khách hàng.");
    const userData = userSnap.data();
    if (userData.status === "LOCKED") {
      throw new Problem(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa.");
    }
    const currentRev = Number(userData.cartRevision || 0);
    if (currentRev !== expectedRev) {
      throw new Problem(409, "CART_CHANGED", "Giỏ hàng đã thay đổi. Đang tải lại dữ liệu mới.");
    }
    if (!lineSnap.exists) {
      throw new Problem(404, "NOT_FOUND", "Sản phẩm không có trong giỏ hàng.");
    }

    const now = FieldValue.serverTimestamp();
    tx.delete(lineRef);
    tx.update(userRef, {
      cartRevision: currentRev + 1,
      updatedAt: now,
    });
  });

  return getCart(uid);
}
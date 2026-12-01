import { SIZES } from "./catalog-query.mjs";

export const colorSwatches = { den: "#292725", trang: "#f8f6f1", nau: "#84604c", xanh: "#83a7c2" };

export function productOptions(variants, rows, requested = {}) {
  const sizes = SIZES.filter((size) => rows.some((row) => row.size === size) || variants.some((v) => v.size === size));
  const colors = [...new Map(variants.map((v) => [v.colorCode, v.colorName]))]
    .sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const matches = variants.filter((v) => (!requested.size || v.size === requested.size) &&
    (!requested.color || v.colorCode === requested.color));
  matches.sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) ||
    sizes.indexOf(a.size) - sizes.indexOf(b.size) || a.colorName.localeCompare(b.colorName, "vi"));
  // Preserve explicit choices, including a pair that has since sold out.
  const size = requested.size || matches[0]?.size || "";
  const color = requested.color || matches[0]?.colorCode || "";
  return { sizes, colors, size, color, variant: variants.find((v) => v.size === size && v.colorCode === color) };
}

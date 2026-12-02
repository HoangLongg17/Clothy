import "server-only";
import { formatCm, formatSizeRange } from "../size-chart.mjs";

// getProduct supplies rows in measurement order and only active SKUs of this product.
export function sizeAdvice({ sizeChart, variants }, tenths, colorCode) {
  const { rows } = sizeChart;
  const invalidChart = !rows.length || new Set(rows.map((row) => row.size)).size !== rows.length ||
    rows.some((row, i) => row.minCm < 40 || row.maxCm > 200 || (i > 0 && row.minCm < rows[i - 1].maxCm));
  if (invalidChart) {
    return { status: "CHART_UNAVAILABLE", size: null, reason: "Bảng size của mẫu này đang được cập nhật." };
  }

  const index = rows.findIndex(({ minCm, maxCm }, i) => {
    const first = Math.ceil(minCm * 10);
    const last = i === rows.length - 1 ? Math.floor(maxCm * 10) : Math.ceil(maxCm * 10) - 1;
    return tenths >= first && tenths <= last;
  });
  const measurement = formatCm(tenths / 10) + " cm";
  if (index === -1) {
    return { status: "NO_MATCH", size: null,
      reason: `${measurement} không thuộc khoảng nào trong bảng size của mẫu này. Hãy xem lại cách đo rồi nhập lại.` };
  }

  const { size, minCm, maxCm } = rows[index];
  const maxInclusive = index === rows.length - 1;
  const range = { minCm, maxCm, maxInclusive };
  const sameSize = variants.filter((sku) => sku.size === size);
  const availableColors = sameSize.filter((sku) => sku.stock > 0)
    .map(({ colorCode, colorName, stock }) => ({ colorCode, colorName, stock }))
    .sort((a, b) => a.colorName.localeCompare(b.colorName, "vi"));
  let selectedColor = null;
  if (colorCode) {
    const sku = sameSize.find((item) => item.colorCode === colorCode);
    const colorName = sku?.colorName ?? variants.find((item) => item.colorCode === colorCode)?.colorName ?? colorCode;
    selectedColor = { colorCode, colorName, stock: sku?.stock ?? 0 };
  }
  return { status: "MATCH", size, range, reason: `${measurement} thuộc khoảng ${formatSizeRange(range, maxInclusive)} cm.`,
    selectedColor, availableColors };
}

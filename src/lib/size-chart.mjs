export const measurements = {
  CHEST: {
    label: "Vòng ngực",
    instruction: "Đo quanh phần đầy nhất của ngực, giữ thước ngang và thả lỏng khi đo.",
  },
  WAIST: {
    label: "Vòng eo",
    instruction: "Đo quanh phần nhỏ nhất của eo, giữ thước ngang và thả lỏng bụng khi đo.",
  },
};

const centimetres = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 20 });
export const formatCm = (value) => centimetres.format(value);

export function formatSizeRange({ minCm, maxCm }, maxInclusive) {
  return `${formatCm(minCm)} đến ${maxInclusive ? "" : "dưới "}${formatCm(maxCm)}`;
}

export const measurementHelp = "Nhập từ 40 đến 200 cm, tối đa một chữ số thập phân. Có thể dùng dấu phẩy hoặc dấu chấm.";

// Keep the decimal digit exact and accept either decimal separator used on Vietnamese keyboards.
export function parseMeasurementTenths(value) {
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") return null;
  const match = /^(\d+)(?:[,.](\d))?$/.exec(value.trim());
  if (!match) return null;
  const tenths = Number(match[1]) * 10 + Number(match[2] ?? 0);
  return tenths >= 400 && tenths <= 2000 ? tenths : null;
}

export function measurementGuide(chart) {
  const defaults = measurements[chart.measureType];
  const instruction = typeof chart.instruction === "string" ? chart.instruction.trim() : "";
  return {
    label: defaults?.label ?? "Số đo",
    instruction: instruction || defaults?.instruction || "",
  };
}

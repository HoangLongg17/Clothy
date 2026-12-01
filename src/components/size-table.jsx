import { formatCm } from "@/lib/size-chart.mjs";

export default function SizeTable({ rows, measurement, showCaption = false }) {
  if (!rows.length) return <p>Bảng số đo đang được cập nhật.</p>;
  return <table className="size-table">
    <caption className={showCaption ? undefined : "sr-only"}>Bảng {measurement.toLocaleLowerCase("vi")} (cm)</caption>
    <thead className={showCaption ? "sr-only" : undefined}>
      <tr><th scope="col">Kích cỡ</th><th scope="col">{measurement} (cm)</th></tr>
    </thead>
    <tbody>{rows.map((row, index) => <tr key={row.size}>
      <th scope="row">{row.size}</th>
      <td>{formatCm(row.minCm)} đến {index < rows.length - 1 && "dưới "}{formatCm(row.maxCm)}</td>
    </tr>)}</tbody>
  </table>;
}

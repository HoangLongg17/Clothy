"use client";

import { useRef } from "react";
import { Icon } from "./shop-ui";

const cm = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

export default function ProductSizeChart({ chart, name, brand }) {
  const dialog = useRef(null);
  const measurement = { CHEST: "Vòng ngực", WAIST: "Vòng eo" }[chart.measureType] ?? "Số đo";
  return <>
    <button type="button" className="chart-link text-link" aria-haspopup="dialog"
      onClick={() => dialog.current.showModal()}>Xem bảng size <Icon name="right" /></button>
    <dialog className="product-dialog" ref={dialog} aria-labelledby="chart-title">
      <h2 id="chart-title">Bảng size</h2>
      <p>{name} · {brand}</p>
      {chart.rows.length > 0 ? <table className="size-table">
        <thead><tr><th scope="col">Kích cỡ</th><th scope="col">{measurement} (cm)</th></tr></thead>
        <tbody>{chart.rows.map((row, index) => <tr key={row.size}>
          <th scope="row">{row.size}</th>
          <td>{cm.format(row.minCm)} đến {index < chart.rows.length - 1 && "dưới "}{cm.format(row.maxCm)}</td>
        </tr>)}</tbody>
      </table> : <p>Bảng số đo đang được cập nhật.</p>}
      {chart.instruction && <p>{chart.instruction}</p>}
      <form method="dialog"><button className="button">Đóng bảng size</button></form>
    </dialog>
  </>;
}

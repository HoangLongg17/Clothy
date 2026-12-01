"use client";

import { useRef } from "react";
import { measurementGuide } from "@/lib/size-chart.mjs";
import SizeTable from "./size-table";

export default function ProductSizeChart({ chart, name, brand }) {
  const dialog = useRef(null);
  const { label, instruction } = measurementGuide(chart);
  return <>
    <button type="button" className="chart-link text-link" aria-haspopup="dialog"
      onClick={() => dialog.current.showModal()}>Xem bảng size</button>
    <dialog className="product-dialog" ref={dialog} aria-labelledby="chart-title">
      <h2 id="chart-title">Bảng size</h2>
      <p>{name} · {brand}</p>
      <SizeTable rows={chart.rows} measurement={label} />
      {instruction && <p>{instruction}</p>}
      <form method="dialog"><button className="button">Đóng bảng size</button></form>
    </dialog>
  </>;
}

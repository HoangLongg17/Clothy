"use client";

import { useRef, useState } from "react";
import { formatCm, parseMeasurementTenths } from "@/lib/size-chart.mjs";
import { Icon } from "./shop-ui";

const inputHelp = "Nhập từ 40 đến 200 cm, tối đa một chữ số thập phân. Có thể dùng dấu phẩy hoặc dấu chấm.";

export default function MeasurementForm({ label, example }) {
  const input = useRef(null);
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(false);
  const tenths = parseMeasurementTenths(value);
  const invalid = checked && tenths === null;

  function compare() {
    setChecked(true);
    if (tenths === null) {
      input.current.focus();
      return;
    }
    setValue(formatCm(tenths / 10));
  }

  return <form className="measurement-form" action={compare} autoComplete="off" noValidate>
    <div className="measurement-label">
      <label htmlFor="measurement-cm">{label} (cm)</label>
      <span aria-hidden="true">40–200 cm</span>
    </div>
    <input ref={input} id="measurement-cm" type="text" inputMode="decimal" required
      spellCheck={false} autoComplete="off" placeholder={`Ví dụ ${example}`} value={value}
      aria-invalid={invalid || undefined} aria-describedby="measurement-help"
      onChange={(event) => { setValue(event.target.value); setChecked(false); }} />
    <p id="measurement-help" className={invalid ? "measurement-error" : "sr-only"}
      role={invalid ? "alert" : undefined}>{inputHelp}</p>
    <button className="button measurement-submit" type="submit">
      Đối chiếu với bảng size <Icon name="ruler" />
    </button>
    <output className="measurement-reading" htmlFor="measurement-cm" aria-live="polite">
      {checked && tenths !== null && <>{label} của bạn <strong>{formatCm(tenths / 10)} cm</strong></>}
    </output>
  </form>;
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { catalogUrl } from "@/lib/catalog-query.mjs";
import { formatCm, measurementGuide, measurementHelp, parseMeasurementTenths } from "@/lib/size-chart.mjs";
import { Icon } from "./shop-ui";
import SizeTable from "./size-table";

function availabilityText({ size, selectedColor, availableColors }) {
  if (selectedColor?.stock > 0) return `Màu ${selectedColor.colorName} còn ${selectedColor.stock} chiếc.`;
  const selected = selectedColor ? `Size ${size} màu ${selectedColor.colorName} hiện hết hàng. ` : "";
  if (!availableColors.length) return selected + `Size ${size} hiện không còn màu nào.`;
  const colors = availableColors.map((color) => `${color.colorName} (${color.stock} chiếc)`).join(", ");
  return selected + `Size ${size} còn màu ${colors}.`;
}

function AdviceActions({ advice, productId, returnHref, onReset }) {
  if (advice?.error?.code === "NOT_FOUND") {
    return <Link className="text-link sizing-return" href="/danh-muc">Xem danh mục sản phẩm <Icon name="right" /></Link>;
  }
  if (advice?.status === "NO_MATCH") {
    return <button type="button" className="button sizing-reset" onClick={onReset}>Nhập lại số đo</button>;
  }
  if (advice?.status === "MATCH") {
    const choices = advice.selectedColor?.stock > 0 ? [advice.selectedColor] : advice.availableColors;
    return <div className="sizing-actions">
      {choices.length ? choices.map((color) => <Link className="button" key={color.colorCode} prefetch={false}
        href={catalogUrl("/san-pham/" + productId, { size: advice.size, color: color.colorCode })}>
        Chọn size {advice.size} · Màu {color.colorName}
      </Link>) : <Link className="button" href={returnHref}>Về sản phẩm · Xem size khác</Link>}
    </div>;
  }
  return <Link className="text-link sizing-return" href={returnHref}>Về trang sản phẩm <Icon name="right" /></Link>;
}

export default function MeasurementForm({ productId, initialChart, colorCode, returnHref }) {
  const input = useRef(null);
  const feedback = useRef(null);
  const request = useRef(null);
  const [chart, setChart] = useState(initialChart);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(null);
  const { label, instruction } = measurementGuide(chart);
  const invalid = result?.error?.field === "measurementCm";
  const match = result?.status === "MATCH";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (result?.status) feedback.current?.focus({ preventScroll: true });
  }, [result]);

  function edit(next) {
    request.current?.abort();
    request.current = null;
    setValue(next);
    setPending(false);
    setResult(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (request.current) return;
    const tenths = parseMeasurementTenths(value);
    if (tenths === null) {
      setResult({ error: { field: "measurementCm", message: measurementHelp } });
      input.current.focus();
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setValue(formatCm(tenths / 10));
    setPending(true);
    setResult(null);
    try {
      const response = await fetch("/api/size-advice", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        signal: controller.signal, body: JSON.stringify({ productId, measurementCm: value.trim(), colorCode: colorCode ?? undefined }),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok) {
        setChart(data.sizeChart);
        if (data.sizeChart.measureType !== chart.measureType) {
          setValue("");
          setResult({ error: { message: "Bảng size đã thay đổi. Hãy nhập lại số đo theo hướng dẫn mới." } });
          input.current?.focus();
          return;
        }
      }
      setResult(data);
    } catch {
      if (!controller.signal.aborted) {
        setResult({ error: { message: "Chưa nhận được kết quả tư vấn. Bạn có thể thử lại." } });
      }
    } finally {
      if (request.current === controller && !controller.signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  return <>
    {instruction && <p className="sizing-instruction">{instruction}</p>}
    {chart.rows.length > 0 && <form className="measurement-form" method="post" onSubmit={submit} autoComplete="off" noValidate>
      <div className="measurement-label">
        <label htmlFor="measurement-cm">{label} (cm)</label><span aria-hidden="true">40–200 cm</span>
      </div>
      <input ref={input} id="measurement-cm" type="text" inputMode="decimal" required spellCheck={false}
        autoComplete="off" placeholder={chart.measureType === "WAIST" ? "Ví dụ 72" : "Ví dụ 92"} value={value}
        aria-invalid={invalid || undefined} aria-describedby="measurement-help" onChange={(event) => edit(event.target.value)} />
      <p id="measurement-help" className={invalid ? "measurement-error" : "sr-only"} role={invalid ? "alert" : undefined}>
        {measurementHelp}
      </p>
      {!result?.status && <button className="button measurement-submit" type="submit" disabled={pending}>
        {pending ? "Đang xem bảng size…" : "Xem gợi ý size"} <Icon name="ruler" />
      </button>}
    </form>}
    {result?.error && !invalid && <p className="measurement-error" role="alert">{result.error.message}</p>}
    <div aria-live="polite" aria-atomic="true">
      {result?.status && <section className={"sizing-result" + (match ? " matched" : "")}
        ref={feedback} tabIndex={-1} aria-labelledby="advice-title">
        <h2 id="advice-title"><Icon name={match ? "check" : "ruler"} />
          {match ? "Gợi ý size " + result.size : result.status === "NO_MATCH" ? "Chưa có size phù hợp" : "Chưa thể gợi ý size"}
        </h2>
        <p>{result.reason}{match && " " + availabilityText(result)}</p>
      </section>}
    </div>
    {result?.status !== "CHART_UNAVAILABLE" && <SizeTable rows={chart.rows} measurement={label} showCaption />}
    <AdviceActions advice={result} productId={productId} returnHref={returnHref}
      onReset={() => { edit(""); input.current?.focus(); }} />
    {chart.rows.length > 0 && <p className="sizing-privacy">Số đo chỉ dùng cho lần tư vấn này.</p>}
  </>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { colorSwatches, productOptions } from "@/lib/product-options.mjs";
import { Icon } from "./shop-ui";
import ProductSizeChart from "./product-size-chart";
import ProductAddButton from "./product-add-button";

export default function ProductChoices({ slug, name, brand, variants, soldOut, chart, emulator, initialSelection }) {
  const [requested, setRequested] = useState(initialSelection);
  const [busy, setBusy] = useState(false);
  const { size, color, sizes, colors, variant } = productOptions(variants, chart.rows, requested);
  const colorName = colors.find(([code]) => code === color)?.[1];
  useEffect(() => {
    function restore() {
      const url = new URL(window.location.href);
      if (url.pathname === "/san-pham/" + slug) {
        setRequested({ size: url.searchParams.get("size"), color: url.searchParams.get("color") });
      }
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [slug]);
  function select(nextSize, nextColor) {
    setRequested({ size: nextSize, color: nextColor });
    const url = new URL(window.location.href);
    if (nextSize) url.searchParams.set("size", nextSize);
    if (nextColor) url.searchParams.set("color", nextColor);
    window.history.replaceState(null, "", url);
  }
  let status = "Vui lòng chọn kích cỡ và màu sắc.";
  if (soldOut) status = "Hết hàng ở tất cả kích cỡ và màu.";
  else if (size && color) status = variant
    ? (variant.stock > 0 ? `Còn ${variant.stock} chiếc` : "Hết hàng") + ` · ${size} / ${variant.colorName}`
    : `Chưa có biến thể ${size} / ${colorName ?? color}.`;

  return <div className="product-choices">
    <fieldset className="choice-group" disabled={busy}>
      <legend>Màu sắc{colorName && " · " + colorName}</legend>
      <div className="choice-list">{colors.map(([code, label]) => <label className="color-choice" key={code}>
        <input type="radio" name="color" value={code} checked={code === color} onChange={() => select(size, code)} />
        {Object.hasOwn(colorSwatches, code) && <span className="swatch" style={{ backgroundColor: colorSwatches[code] }} />}
        {label}
      </label>)}</div>
    </fieldset>
    <div className="size-choice-row">
      <div className="size-help">
        <ProductSizeChart chart={chart} name={name} brand={brand} />
        <Link className="text-link" href={{ pathname: "/san-pham/" + slug, query: { "tu-van": "size", size, color } }}>
          Tư vấn chọn size <Icon name="right" />
        </Link>
      </div>
      <fieldset className="choice-group" disabled={busy}>
        <legend>Kích cỡ</legend>
        <div className="choice-list">{sizes.map((value) => <label className="size-choice" key={value}>
          <input type="radio" name="size" value={value} checked={size === value} onChange={() => select(value, color)} />
          {value}
        </label>)}</div>
      </fieldset>
    </div>
    <p className={variant?.stock > 0 ? "availability" : "availability sold"} role="status">{status}</p>
    <ProductAddButton slug={slug} name={name}
      variant={variant} emulator={emulator} busy={busy} setBusy={setBusy} />
  </div>;
}

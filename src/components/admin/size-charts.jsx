"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SIZES } from "@/lib/catalog-query.mjs";
import { measurements } from "@/lib/size-chart.mjs";
import { DataView, useSave } from "../account/data-view";
import { Field } from "../account/form-ui";
import { useSession } from "../account/session";
import { Heading, SaveFooter, Table } from "./admin-shell";

const listHref = "/admin/bang-kich-co";
const endpoint = "/api/admin/size-charts";
const sizeOptions = SIZES.map((size) => [size, size]);
const referenceOptions = (items) => [["", "Chọn…"], ...items.map((item) => [item.id, item.name + (item.active ? "" : " (đã ẩn)")])];

export function SizeCharts({ id, creating }) {
  const paths = ["/api/admin/categories", "/api/admin/brands", id ? endpoint + "/" + encodeURIComponent(id) : endpoint];
  return <DataView key={id || (creating ? "new" : "list")} paths={paths}>{([categories, brands, result], reload) => {
    if (id || creating) return <ChartEditor key={id ? id + ":" + result.revision : "new"} chart={id ? result : null}
      categories={categories.items} brands={brands.items} existing={creating ? result.items : []} reload={reload}/>;
    const categoryNames = new Map(categories.items.map((item) => [item.id, item.name]));
    const brandNames = new Map(brands.items.map((item) => [item.id, item.name]));
    return <><Heading title="Bảng kích cỡ" description="Mỗi bảng kích cỡ áp dụng cho một cặp thương hiệu và danh mục."
      action={<Link className="button" href={listHref + "?tao=1"}>Tạo bảng kích cỡ</Link>}/>
      <div className="size-chart-list"><Table label="Bảng kích cỡ" heads={["Danh mục / Thương hiệu", "Loại số đo", "Các size", "Đơn vị"]} empty={!result.items.length}>
        {result.items.map((chart) => <tr key={chart.id}>
          <th scope="row"><Link href={listHref + "/" + encodeURIComponent(chart.id)}>
            {categoryNames.get(chart.categoryId) || chart.categoryId} · {brandNames.get(chart.brandId) || chart.brandId}</Link></th>
          <td>{measurements[chart.measureType]?.label || "—"}</td>
          <td>{(Array.isArray(chart.rows) ? chart.rows : []).map((row) => row?.size).filter(Boolean).join(" / ") || "—"}</td><td>cm</td>
        </tr>)}
      </Table></div></>;
  }}</DataView>;
}

function cmValue(value) {
  const digits = String(value).trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(digits) ? Number(digits) : null;
}

function ChartEditor({ chart, categories, brands, existing, reload }) {
  const router = useRouter();
  const { api } = useSession();
  const state = useSave();
  const [brandId, setBrandId] = useState(chart?.brandId || "");
  const [categoryId, setCategoryId] = useState(chart?.categoryId || "");
  const [instruction, setInstruction] = useState(chart?.instruction || null);
  const [rows, setRows] = useState(() => (Array.isArray(chart?.rows) ? chart.rows : [{ size: "S" }])
    .map((row, key) => ({ key, size: row?.size ?? "", minCm: row?.minCm ?? "", maxCm: row?.maxCm ?? "" })));
  const nextKey = useRef(rows.length);
  const category = categories.find((item) => item.id === categoryId);
  const brand = brands.find((item) => item.id === brandId);
  const measureType = category?.measureType;
  const measure = measurements[measureType];
  const guide = instruction ?? measure?.instruction ?? "";
  const duplicate = existing.find((item) => item.brandId === brandId && item.categoryId === categoryId);

  function changeRow(key, name, value) {
    setRows((current) => current.map((row) => row.key === key ? { ...row, [name]: value } : row));
  }
  function addRow() {
    const size = SIZES.find((candidate) => !rows.some((row) => row.size === candidate));
    setRows([...rows, { key: nextKey.current++, size, minCm: "", maxCm: "" }]);
  }
  function save(event) {
    event.preventDefault();
    state.save(async () => {
      const body = {
        ...(chart ? { expectedRevision: chart.revision } : { brandId, categoryId }),
        measureType, instruction: guide,
        rows: rows.map(({ size, minCm, maxCm }) => ({ size, minCm: cmValue(minCm), maxCm: cmValue(maxCm) })),
      };
      await api(chart ? endpoint + "/" + encodeURIComponent(chart.id) : endpoint, { method: chart ? "PATCH" : "POST", body });
      router.push(listHref);
    });
  }
  return <><Heading title={chart ? "Bảng size · " + (brand?.name || brandId) : "Tạo bảng kích cỡ"}/>
    <form className="detail-panel form-grid chart-form" onSubmit={save} noValidate>
      {chart ? <Field name="measureType" label="Danh mục / Loại số đo" value={(category?.name || categoryId) + " / " + (measure?.label || "—") + " (cm)"} readOnly error={state.error}/>
        : <>
          <Field name="brandId" label="Thương hiệu" options={referenceOptions(brands)} value={brandId} required
            onChange={(e) => setBrandId(e.target.value)} error={state.error}/>
          <Field name="categoryId" label="Danh mục" options={referenceOptions(categories)} value={categoryId} required
            onChange={(e) => setCategoryId(e.target.value)} hint={measure && measure.label + " (cm)"} error={state.error}/>
        </>}
      {duplicate && <p className="wide form-alert">Cặp này đã có bảng kích cỡ. <Link className="text-link"
        href={listHref + "/" + encodeURIComponent(duplicate.id)}>Mở bảng hiện có</Link></p>}
      {!chart && (!brands.length || !categories.length) && <p className="wide">
        Cần có thương hiệu và danh mục trước khi tạo bảng. <Link href="/admin/danh-muc" className="text-link">Quản lý danh mục và thương hiệu</Link>
      </p>}
      {rows.map((row, index) => <fieldset key={row.key} className="chart-range">
        <legend>Size {row.size}</legend>
        <div className="chart-range-controls">
          <Field name={"rows." + index + ".size"} label="Size" value={row.size} options={sizeOptions} error={state.error}
            onChange={(e) => changeRow(row.key, "size", e.target.value)}/>
          <Field name={"rows." + index + ".minCm"} label="Từ (cm)" value={row.minCm} inputMode="decimal" required error={state.error}
            onChange={(e) => changeRow(row.key, "minCm", e.target.value)}/>
          <Field name={"rows." + index + ".maxCm"} label="Đến (cm)" value={row.maxCm} inputMode="decimal" required error={state.error}
            onChange={(e) => changeRow(row.key, "maxCm", e.target.value)}/>
          <button type="button" className="row-button" aria-label={"Bỏ size " + row.size}
            onClick={() => setRows(rows.filter((item) => item.key !== row.key))}>Bỏ</button>
        </div>
      </fieldset>)}
      <div className="chart-range-actions wide">
        <button className="secondary-btn" type="button" onClick={addRow} disabled={rows.length >= SIZES.length}>Thêm size</button>
        <p className="muted">Mốc đo từ 40 đến 200 cm. Mỗi khoảng tính mốc dưới. Khoảng cuối tính cả mốc trên.</p>
      </div>
      <div className="wide"><Field name="instruction" label="Hướng dẫn đo" multiline value={guide} required error={state.error}
        onChange={(e) => setInstruction(e.target.value)}/></div>
      <SaveFooter state={state} label={chart ? "Lưu thay đổi" : "Tạo bảng"} back={listHref} reload={chart ? reload : undefined}
        disabled={!chart && (!!duplicate || !brands.length || !categories.length)}/>
    </form></>;
}

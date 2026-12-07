"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { productPhotos, statusNames } from "@/lib/merchandise-fields.mjs";
import { Price } from "../shop-ui";
import { useSession } from "../account/session";
import { DataView, useSave } from "../account/data-view";
import { Field, Feedback } from "../account/form-ui";
import { Badge, Heading, SaveFooter, Table } from "./admin-shell";

const base = "/api/admin/";
export function Products({ id, creating, startingTab }) {
  if (!id && !creating) return <><Heading title="Sản phẩm" description="Chọn một sản phẩm để sửa nội dung, SEO và biến thể."
    action={<Link className="button" href="/admin/san-pham?tao=1">Thêm sản phẩm <span aria-hidden="true">＋</span></Link>}/>
    <DataView paths={[base + "products", base + "categories"]}>{([products, categories]) =>
      <Table label="Danh sách sản phẩm" heads={["Tên sản phẩm","Mã","Danh mục","Giá bán","Trạng thái"]} empty={!products.items.length}>
        {products.items.map((p) => <tr key={p.id}><th scope="row"><Link href={"/admin/san-pham/" + p.id}>{p.name}</Link></th><td>{p.id}</td>
          <td>{categories.items.find((c) => c.id === p.categoryId)?.name || "—"}</td><td>{p.priceVnd ? <Price value={p.priceVnd}/> : "—"}</td>
          <td><Badge active={p.status === "ACTIVE"}>{p.status === "ACTIVE" ? "Công bố" : statusNames[p.status]}</Badge></td></tr>)}</Table>}</DataView></>;
  const paths = ["categories", "brands", "size-charts"].map((p) => base + p);
  if (id) paths.push(base + "products/" + encodeURIComponent(id), base + "variants?productId=" + encodeURIComponent(id));
  return <DataView paths={paths}>{([cats, brands, charts, p, variants], reload) => <ProductWorkspace
    key={p?.id || "new"} product={p} cats={cats.items} brands={brands.items} charts={charts.items} variants={variants?.items || []}
    startingTab={startingTab} reload={reload}/>}</DataView>;
}

function ProductWorkspace(props) {
  const { product, charts, variants, reload, startingTab } = props;
  const [tab, setTab] = useState(startingTab === "variants" ? "variants" : "info");
  const chart = charts.find((c) => c.id === product?.sizeChartId);
  return <><Heading title={product?.name || "Tạo sản phẩm nháp"}/>
    {product && <div className="tab-row" aria-label="Nội dung sản phẩm"><button aria-pressed={tab === "info"} onClick={() => setTab("info")}>Thông tin sản phẩm</button>
      <button aria-pressed={tab === "variants"} onClick={() => setTab("variants")}>Biến thể và tồn bán</button>
      {product.status === "ACTIVE" && <Link href={"/san-pham/" + product.id}>Xem ở cửa hàng ↗</Link>}</div>}
    {tab === "info" ? <ProductForm key={product?.revision ?? "new"} {...props}/> : <Variants product={product} chart={chart} items={variants} reload={reload}/>}
  </>;
}
const options = (items) => [["", "Chọn…"], ...items.map((item) => [item.id, item.name + (item.active ? "" : " (đã ẩn)")])];
function ProductForm({ product: p, charts, cats, brands, reload }) {
  const state = useSave(), { api } = useSession(), router = useRouter();
  const [category, setCategory] = useState(p?.categoryId || ""), [brand, setBrand] = useState(p?.brandId || "");
  const [images, setImages] = useState(p?.images || []);
  const chart = charts.find((c) => c.categoryId === category && c.brandId === brand);
  function changeImage(index, key, value) { setImages(images.map((i, n) => n === index ? { ...i, [key]: value } : i)); }
  function send(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const price = data.priceVnd.trim(); data.priceVnd = price ? Number(price) : null;
    data.images = images;
    if (p) data.expectedRevision = p.revision;
    state.save(async () => {
      const result = await api(base + "products" + (p ? "/" + p.id : ""), { method: p ? "PATCH" : "POST", body: data });
      if (!p) router.replace("/admin/san-pham/" + result.id);
      else reload();
    });
  }
  return <form onSubmit={send} className="detail-panel form-grid" noValidate>
    <Field name="name" label="Tên sản phẩm" placeholder="Nhập tên sản phẩm" defaultValue={p?.name} required maxLength={120} error={state.error}/>
    <Field name="priceVnd" label="Giá bán (₫)" type="number" min={1} step={1} placeholder="Nhập giá bán" defaultValue={p?.priceVnd ?? ""} error={state.error}/>
    <Field name="categoryId" label="Danh mục" value={category} onChange={(e) => setCategory(e.target.value)} options={options(cats)} error={state.error}/>
    <Field name="brandId" label="Thương hiệu" value={brand} onChange={(e) => setBrand(e.target.value)} options={options(brands)} error={state.error}/>
    <Field name="id" label="Slug sản phẩm" placeholder="ao-thun-co-tron" disabled={!!p} defaultValue={p?.id} error={state.error}/>
    <Field name="sizeChartId" label="Bảng size" value={chart ? chart.id + " · " + chart.rows.map((r) => r.size).join(", ") : "Chưa có bảng phù hợp"} disabled error={state.error}/>
    <Field name="description" label="Mô tả sản phẩm" multiline defaultValue={p?.description} maxLength={3000} error={state.error} hint="10–3.000 ký tự."/>
    <Field name="metaDescription" label="Mô tả SEO" multiline defaultValue={p?.metaDescription} maxLength={160} error={state.error} hint="50–160 ký tự."/>
    <fieldset className="photo-editor wide"><legend>Ảnh sản phẩm</legend>
      {images.map((img, n) => <div className="image-line" key={n}>
        {img.file && <Image alt={img.alt || "Ảnh mẫu đang chọn"} src={"/images/" + img.file} width={56} height={64} unoptimized/>}
        <label>Ảnh {n + 1}{n === 0 ? " · Đại diện" : ""}<select value={img.file} onChange={(e) => changeImage(n,"file",e.target.value)}>
          {productPhotos.map((file) => <option key={file}>{file}</option>)}</select></label>
        <label>Chữ thay thế ảnh {n + 1}<input maxLength={250} value={img.alt} onChange={(e) => changeImage(n,"alt",e.target.value)}/></label>
        <button className="secondary-btn" type="button" aria-label={"Bỏ ảnh " + (n + 1)} onClick={() => setImages(images.filter((_, i) => i !== n))}>Bỏ ảnh</button>
      </div>)}
      {images.length < 5 && <button className="secondary-btn" type="button" onClick={() => setImages([...images, { file: productPhotos[0], alt: "" }])}>Thêm ảnh mẫu</button>}
      {state.error?.field === "images" && <p role="alert">{state.error.message}</p>}
    </fieldset>
    {p && <Field name="status" label="Trạng thái sản phẩm" defaultValue={p.status} options={[["DRAFT","Bản nháp"],["ACTIVE","Công bố"],["HIDDEN","Đã ẩn"]]} error={state.error}/>}
    <SaveFooter state={state} label={p ? "Lưu thay đổi" : "Lưu bản nháp"} back="/admin/san-pham" reload={reload}/>
  </form>;
}
function Variants({ product, chart, items, reload }) {
  const { api } = useSession(), state = useSave();
  const [add, setAdd] = useState(false);
  const sizes = chart?.rows?.map((r) => [r.size, r.size]) || [];
  function toggle(v) {
    state.save(async () => { await api(base + "variants/" + encodeURIComponent(v.id), { method: "PATCH",
      body: { expectedRevision: v.revision, active: !v.active } }); reload(); }, v.active ? "Đã ẩn biến thể." : "Đã kích hoạt biến thể.");
  }
  function create(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    state.save(async () => { await api(base + "variants", { method: "POST", body: { ...values, stock: Number(values.stock), productId: product.id } });
      setAdd(false); reload(); }, "Đã tạo biến thể.");
  }
  return <section className="detail-panel"><div className="action-row"><h2>Biến thể và tồn bán</h2>
    {!add && <button className="secondary-btn" disabled={!sizes.length} onClick={() => setAdd(true)}>Thêm biến thể</button>}</div>
    {!sizes.length && <p className="muted">Sản phẩm cần bảng kích cỡ phù hợp để tạo biến thể.</p>}
    {add && <form className="variant-form form-grid" onSubmit={create}>
      <Field label="Size" name="size" options={sizes} error={state.error}/>
      <Field label="Mã màu" name="colorCode" placeholder="den" required error={state.error}/>
      <Field label="Tên màu" name="colorName" placeholder="Đen" required error={state.error}/>
      <Field label="Tồn ban đầu" name="stock" type="number" min={0} step={1} defaultValue={0} required error={state.error}/>
      <div className="action-row wide"><button type="button" className="secondary-btn" onClick={() => setAdd(false)}>Quay lại</button>
        <button className="button" disabled={state.busy}>Tạo biến thể</button></div></form>}
    <Feedback error={state.error} message={state.notice}/>
    {state.error?.code === "STATE_CONFLICT" && <button className="text-link" onClick={reload}>Tải lại dữ liệu</button>}
    <Table label="Biến thể sản phẩm" empty={!items.length} heads={["Size","Mã màu","Màu sắc","Tồn bán","Trạng thái","Thao tác"]}>
      {items.map((v) => <tr key={v.id}><th scope="row">{v.size}</th><td>{v.colorCode}</td><td>{v.colorName}</td><td>{v.stock}</td>
        <td><Badge active={v.active}>{v.active ? "Hoạt động" : "Đã ẩn"}</Badge></td>
        <td><button type="button" className="row-button" disabled={state.busy} onClick={() => toggle(v)}>{v.active ? "Ẩn biến thể" : "Kích hoạt"}</button>
          <Link className="row-button" href={"/admin/san-pham/" + encodeURIComponent(product.id) + "/dieu-chinh-ton-kho/" + encodeURIComponent(v.id)}>
            Điều chỉnh tồn
          </Link></td></tr>)}
    </Table></section>;
}

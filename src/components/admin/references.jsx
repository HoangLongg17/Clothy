"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "../account/session";
import { DataView, useSave } from "../account/data-view";
import { Field } from "../account/form-ui";
import { Badge, Heading, SaveFooter, Table } from "./admin-shell";

const types = { categories: ["Danh mục", "danh-muc"], brands: ["Thương hiệu", "thuong-hieu"] };
export function References({ type, id, creating }) {
  if (id || creating) return <DataView paths={creating ? [] : ["/api/admin/" + type + "/" + encodeURIComponent(id)]}>{([item], reload) =>
    <ReferenceForm key={type + (item?.id || "") + (item?.revision ?? "")} type={type} item={item} reload={reload}/>}</DataView>;
  return <><Heading title="Danh mục & thương hiệu" description="Quản lý tên hiển thị, mã đường dẫn và trạng thái công khai."
    action={<div className="action-row"><Link className="secondary-btn" href="/admin/thuong-hieu?tao=1">Thêm thương hiệu</Link><Link className="button" href="/admin/danh-muc?tao=1">Thêm danh mục</Link></div>}/>
    <DataView paths={["/api/admin/categories", "/api/admin/brands"]}>{(groups) => <Table label="Danh mục và thương hiệu" heads={["Tên hiển thị","Loại","Slug","Trạng thái"]} empty={groups.every((group) => !group.items.length)}>
      {groups.map((g, i) => { const [label, route] = types[i ? "brands" : "categories"]; return g.items.map((row) => <tr key={route + row.id}>
        <th scope="row"><Link href={"/admin/" + route + "/" + row.id}>{row.name}</Link></th><td>{label}</td><td>{row.id}</td>
        <td><Badge active={row.active}>{row.active ? "Hoạt động" : "Đã ẩn"}</Badge></td></tr>); })}</Table>}</DataView></>;
}
function ReferenceForm({ type, item, reload }) {
  const [label, route] = types[type]; const router = useRouter();
  const { api } = useSession(); const state = useSave();
  function send(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    data.active = data.active === "true";
    if (item) data.expectedRevision = item.revision;
    state.save(async () => {
      const res = await api("/api/admin/" + type + (item ? "/" + item.id : ""), { method: item ? "PATCH" : "POST", body: data });
      if (!item) router.replace("/admin/" + route + "/" + res.id); else reload();
    });
  }
  return <><Heading title={(item ? "Chỉnh sửa " : "Thêm ") + label.toLowerCase()}/><form className="detail-panel form-grid" onSubmit={send} noValidate>
    <Field name="name" label="Tên hiển thị" defaultValue={item?.name} required error={state.error}/>
    <Field name="id" label="Mã đường dẫn (slug)" defaultValue={item?.id} disabled={!!item} required error={state.error}/>
    {type === "categories" && <Field name="measureType" label="Loại số đo" disabled={!!item} defaultValue={item?.measureType || "CHEST"} options={[["CHEST","Vòng ngực"],["WAIST","Vòng eo"]]}/>}
    <Field name="active" label="Trạng thái" defaultValue={String(item?.active ?? true)} options={[["true","Hoạt động"],["false","Đã ẩn"]]}/>
    <SaveFooter state={state} reload={reload} back="/admin/danh-muc" label={item ? "Lưu thay đổi" : "Tạo mới"}/></form></>;
}

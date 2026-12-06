"use client";

import { useRef } from "react";
import { DataView, useSave } from "../account/data-view";
import { Field } from "../account/form-ui";
import { useSession } from "../account/session";
import { Heading, SaveFooter } from "./admin-shell";

export function InventoryAdjustment({ productId, variantId }) {
  return <DataView paths={["/api/admin/variants/" + encodeURIComponent(variantId)]}>
    {([variant], reload) => <AdjustmentForm productId={productId} variantId={variantId} variant={variant} reload={reload}/>}
  </DataView>;
}

function AdjustmentForm({ productId, variantId, variant, reload }) {
  const { api } = useSession();
  const state = useSave();
  const pendingAdjustment = useRef(null);

  function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const delta = Number(values.get("delta"));
    const reason = String(values.get("reason") || "").trim();
    const signature = JSON.stringify([variantId, delta, reason]);
    if (pendingAdjustment.current?.signature !== signature) {
      pendingAdjustment.current = { signature, id: globalThis.crypto.randomUUID() };
    }
    const adjustmentId = pendingAdjustment.current.id;
    state.save(async () => {
      await api("/api/admin/variants/" + encodeURIComponent(variantId) + "/adjust", {
        method: "POST",
        body: { adjustmentId, delta, reason },
      });
      pendingAdjustment.current = null;
      reload();
    }, "Đã điều chỉnh tồn kho.");
  }

  return <>
    <Heading title="Điều chỉnh tồn kho"/>
    <form className="detail-panel form-grid inventory-adjustment-form" onSubmit={submit}>
      <Field name="sku" label="SKU" readOnly value={variant.id || variantId}/>
      <Field name="stock" label="Tồn hiện tại" readOnly value={Number(variant.stock || 0) + " chiếc"}/>
      <Field name="delta" label="Chênh lệch" type="number" step={1} placeholder="+1 hoặc -1" required
        hint="Số dương để nhập thêm, số âm để xuất kho." error={state.error}/>
      <Field name="reason" label="Lý do điều chỉnh" placeholder="Nhập lý do" minLength={5} maxLength={200} required
        error={state.error}/>
      <SaveFooter state={state} label={state.busy ? "Đang lưu…" : "Lưu thay đổi"}
        back={"/admin/san-pham/" + encodeURIComponent(productId) + "?tab=variants"} reload={reload}/>
    </form>
  </>;
}

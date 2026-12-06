"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { DataView, dateText, useSave } from "../account/data-view";
import { Field, Feedback } from "../account/form-ui";
import { useSession } from "../account/session";
import { Badge, Heading, Table } from "./admin-shell";

const statusNames = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  SHIPPING: "Đang giao",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};
const paymentNames = {
  COD: "Thanh toán khi nhận hàng",
  BANK_SIM: "Chuyển khoản mô phỏng",
};
const paymentStatusNames = {
  COD_DUE: "Chờ thu tiền",
  SIM_PENDING: "Chờ xác nhận mô phỏng",
  SIM_PAID: "Đã thanh toán mô phỏng",
  COD_COLLECTED: "Đã thu tiền",
  VOID: "Đã hủy thanh toán",
};
const statusOptions = [["", "Tất cả trạng thái"], ...Object.entries(statusNames)];
const money = (value) => Number(value || 0).toLocaleString("vi-VN") + " ₫";

function OrderList({ data, cursor, setCursor }) {
  return <>
    {data.items.length ? <div className="orders-results">
      <div className="orders-desktop-table"><Table label="Danh sách đơn hàng" heads={["Mã đơn","Người nhận","Thanh toán","Trạng thái","Tổng tiền"]}>
        {data.items.map((order) => <tr key={order.id}>
          <th scope="row"><Link href={"/admin/don-hang/" + encodeURIComponent(order.id)}>{order.orderCode}</Link></th>
          <td>{order.recipientName || "—"}</td>
          <td>{paymentNames[order.paymentMethod] || order.paymentMethod}</td>
          <td><Badge active={["CONFIRMED","SHIPPING","COMPLETED"].includes(order.orderStatus)}>
            {statusNames[order.orderStatus] || order.orderStatus}</Badge></td>
          <td>{money(order.grandTotal)}</td>
        </tr>)}
      </Table></div>
      <div className="orders-mobile-cards" aria-label="Danh sách đơn hàng">
        {data.items.map((order) => <article className="order-mobile-card" key={order.id}>
          <Link className="order-mobile-code" href={"/admin/don-hang/" + encodeURIComponent(order.id)}>#{order.orderCode}</Link>
          <p>{paymentNames[order.paymentMethod] || order.paymentMethod}</p>
          <div className="order-mobile-meta"><strong>{money(order.grandTotal)}</strong>
            <Badge active={["CONFIRMED","SHIPPING","COMPLETED"].includes(order.orderStatus)}>
              {statusNames[order.orderStatus] || order.orderStatus}</Badge></div>
          <Link className="order-mobile-detail" href={"/admin/don-hang/" + encodeURIComponent(order.id)}>Xem chi tiết <span aria-hidden="true">→</span></Link>
        </article>)}
      </div>
    </div> : <p className="empty-note">Không tìm thấy đơn hàng phù hợp.</p>}
    {(data.nextCursor || cursor) && <div className="action-links">
      {cursor && <button type="button" onClick={() => setCursor("")}>Về trang đầu</button>}
      {data.nextCursor && <button type="button" onClick={() => setCursor(data.nextCursor)}>Trang tiếp</button>}
    </div>}
  </>;
}

export function Orders({ id }) {
  if (id) return <DataView paths={["/api/admin/orders/" + encodeURIComponent(id)]}>
    {([data], reload) => <OrderDetails data={data} reload={reload}/>}
  </DataView>;
  return <OrderListing/>;
}

function OrderListing() {
  const [draft, setDraft] = useState({ orderCode: "", status: "" });
  const [filter, setFilter] = useState({ orderCode: "", status: "" });
  const [cursor, setCursor] = useState("");
  const query = new URLSearchParams();
  if (filter.orderCode) query.set("orderCode", filter.orderCode);
  if (filter.status) query.set("status", filter.status);
  if (cursor) query.set("cursor", cursor);
  return <>
    <div className="orders-page">
      <Heading title="Đơn hàng" eyebrow={<><span className="orders-eyebrow-desktop">Quản trị</span>
        <span className="orders-eyebrow-mobile">Vận hành cửa hàng</span></>}/>
    <DataView paths={["/api/admin/orders?" + query.toString()]}>
      {([data]) => {
        const summary = data.summary || {};
        const selectStatus = (status) => {
          const nextStatus = filter.status === status ? "" : status;
          setFilter((current) => ({ ...current, status: nextStatus }));
          setDraft((current) => ({ ...current, status: nextStatus }));
          setCursor("");
        };
        return <>
          <div className="orders-stats" aria-label="Số lượng đơn theo trạng thái">
            {SUMMARY_STATUS_ITEMS.map(([status, label]) => <button key={status} type="button"
              className={"orders-stat" + (filter.status === status ? " selected" : "")}
              aria-pressed={filter.status === status} onClick={() => selectStatus(status)}>
              <span>{label}</span><strong>{Number(summary[status] || 0).toLocaleString("vi-VN")}</strong>
            </button>)}
          </div>
          <p className="orders-mobile-summary">{Number(summary.PENDING || 0).toLocaleString("vi-VN")} đơn chờ xác nhận</p>
          <div className="order-list-heading"><h2>Danh sách đơn hàng</h2>
            <p>{data.items.length ? `Đang hiển thị ${data.items.length} đơn` : "Tra cứu và theo dõi đơn hàng"}</p></div>
          <details className="orders-filter">
            <summary>Tìm và lọc đơn hàng</summary>
            <form className="search-line" onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const next = { orderCode: String(values.get("orderCode") || "").trim(), status: String(values.get("status") || "") };
              setDraft(next);
              setFilter(next);
              setCursor("");
            }}>
              <Field name="orderCode" label="Mã đơn hàng" type="search" value={draft.orderCode}
                onChange={(event) => setDraft((current) => ({ ...current, orderCode: event.target.value }))}
                placeholder="Nhập chính xác mã đơn" maxLength={150}/>
              <Field name="status" label="Trạng thái" options={statusOptions} value={draft.status}
                onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}/>
              <button className="button">Tìm đơn hàng</button>
            </form>
          </details>
          <OrderList data={data} cursor={cursor} setCursor={setCursor}/>
        </>;
      }}
    </DataView>
    </div>
  </>;
}

function OrderDetails({ data, reload }) {
  const { api } = useSession();
  const state = useSave();
  const pendingAction = useRef(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const mayCancel = ["PENDING", "CONFIRMED"].includes(data.orderStatus);
  const currentStep = ["PENDING", "CONFIRMED", "SHIPPING", "COMPLETED"].indexOf(data.orderStatus);
  const positiveStatus = ["CONFIRMED", "SHIPPING", "COMPLETED"].includes(data.orderStatus);
  const productSummary = data.items.map((item) => {
    const name = item.productName || item.name || item.variantId || "Sản phẩm";
    return {
      id: item.variantId,
      description: `${name}${item.size ? " · " + item.size : ""}${item.colorName ? " / " + item.colorName : ""} · ${item.quantity} chiếc`,
      unitPrice: Number(item.unitPrice || 0),
      lineTotal: Number(item.lineTotal || 0),
    };
  });

  function perform(action, reason = "") {
    const signature = JSON.stringify([data.id, action, data.orderStatus, reason]);
    if (pendingAction.current?.signature !== signature) {
      pendingAction.current = { signature, id: globalThis.crypto.randomUUID() };
    }
    const actionId = pendingAction.current.id;
    state.save(async () => {
      await api("/api/admin/orders/" + encodeURIComponent(data.id) + "/actions", {
        method: "POST",
        body: { actionId, action, expectedStatus: data.orderStatus, ...(reason ? { reason } : {}) },
      });
      pendingAction.current = null;
      reload();
    }, "Đã cập nhật trạng thái đơn hàng.");
  }

  return <>
    <div className="orders-page order-detail-page">
      <Heading title={"Đơn #" + data.orderCode} eyebrow="Quản trị"/>
      <Link className="order-back-link" href="/admin/don-hang">Về danh sách đơn hàng <span aria-hidden="true">→</span></Link>
      <div className="order-mobile-status"><Badge active={positiveStatus}>{statusNames[data.orderStatus] || data.orderStatus}</Badge></div>
      <div className="order-detail-grid">
        <section className="detail-panel order-overview-panel">
          <h2>Chi tiết đơn</h2>
          <div className="order-recipient">
            <div className="order-recipient-name"><span>Người nhận</span><strong>{data.shipTo.recipientName || "—"}</strong></div>
            {data.shipTo.phone && <span>{data.shipTo.phone}</span>}
            {data.shipTo.address && <span>{data.shipTo.address}</span>}
          </div>
          <ul className="order-product-list">{productSummary.map((item, index) => <li key={item.id || index}>
            <span>{item.description}</span>
            <small className="muted">Đơn giá lúc mua: {money(item.unitPrice)} · Thành tiền: {money(item.lineTotal)}</small>
          </li>)}</ul>
          <div className="order-payment-block">
            <strong>Thanh toán</strong>
            <p>{paymentNames[data.paymentMethod] || data.paymentMethod}</p>
            {data.paymentRef && <p className="muted">Mã tham chiếu: {data.paymentRef}</p>}
            <div className="order-total-row">
              <Badge active={data.paymentStatus === "SIM_PAID" || data.paymentStatus === "COD_COLLECTED"}>
                {paymentStatusNames[data.paymentStatus] || data.paymentStatus}</Badge>
              <strong>{money(data.grandTotal)}</strong>
            </div>
          </div>
          {(Number(data.discount) > 0 || Number(data.shippingFee) > 0) && <dl className="order-compact-totals">
            {Number(data.discount) > 0 && <div><dt>Giảm giá{data.couponSnapshot?.code ? " · " + data.couponSnapshot.code : ""}</dt><dd>−{money(data.discount)}</dd></div>}
            {Number(data.shippingFee) > 0 && <div><dt>Phí giao hàng</dt><dd>{money(data.shippingFee)}</dd></div>}
          </dl>}
          <p className="order-date-note">Đặt lúc {dateText(data.createdAt)} · Cập nhật {dateText(data.updatedAt)}</p>
        </section>

        <section className="detail-panel order-progress-panel">
          <h2>Trạng thái đơn</h2>
          <Badge active={positiveStatus}>{statusNames[data.orderStatus] || data.orderStatus}</Badge>
          {data.orderStatus === "CANCELLED" ? <p className="order-cancelled-note">Đơn hàng đã hủy</p> :
            <ol className="order-progress-list">{ORDER_STEPS.map(([status, label], index) => <li
              className={index === currentStep ? "current" : index < currentStep ? "complete" : ""}
              key={status}><span aria-hidden="true"/><strong>{label}</strong></li>)}</ol>}
          {data.orderStatus === "PENDING" && <button type="button" className="button order-primary-action" disabled={state.busy}
            onClick={() => perform(data.paymentMethod === "COD" ? "CONFIRM_COD" : "CONFIRM_BANK_SIM")}>Xác nhận đơn</button>}
          {data.orderStatus === "CONFIRMED" && <button type="button" className="button order-primary-action" disabled={state.busy}
            onClick={() => perform("START_SHIPPING")}>Bắt đầu giao hàng</button>}
          {data.orderStatus === "SHIPPING" && <button type="button" className="button order-primary-action" disabled={state.busy}
            onClick={() => perform("COMPLETE")}>Hoàn tất đơn hàng</button>}
          {mayCancel && <div className="order-cancel-area">
            {!cancelOpen ? <button type="button" className="order-cancel-toggle" onClick={() => setCancelOpen(true)}>Hủy có lý do <span aria-hidden="true">→</span></button> :
              <form className="order-cancel-form" onSubmit={(event) => {
                event.preventDefault();
                perform("CANCEL", new FormData(event.currentTarget).get("reason"));
              }}>
                <Field name="reason" label="Lý do hủy đơn" multiline minLength={5} maxLength={200} required
                  hint="Từ 5 đến 200 ký tự." error={state.error}/>
                <div className="action-row"><button type="button" className="text-link" disabled={state.busy}
                  onClick={() => setCancelOpen(false)}>Đóng</button>
                  <button type="submit" className="secondary-btn" disabled={state.busy}>Hủy đơn và hoàn kho</button></div>
              </form>}
          </div>}
          {!mayCancel && ["COMPLETED","CANCELLED"].includes(data.orderStatus) &&
            <p className="muted">Đơn hàng đã kết thúc; không còn thao tác khả dụng.</p>}
          <Feedback error={state.error} message={state.notice}/>
          {state.error?.code === "STATE_CONFLICT" && <button type="button" className="secondary-btn" onClick={reload}>Tải lại dữ liệu</button>}
        </section>
      </div>
      <details className="order-history">
        <summary>Lịch sử xử lý đơn hàng</summary>
        {data.events.length ? <ol className="order-timeline">{data.events.map((event) => <li key={event.id}>
          <strong>{statusNames[event.toOrderStatus] || event.action}</strong>
          <span>{dateText(event.createdAt)} · {event.actorRole === "ADMIN" ? "Quản trị viên" : "Khách hàng"}</span>
          {event.reason && <span>Lý do: {event.reason}</span>}
        </li>)}</ol> : <p className="empty-note">Chưa có sự kiện xử lý.</p>}
        {data.cancelReason && <p className="muted">Lý do hủy: {data.cancelReason}</p>}
      </details>
    </div>
  </>;
}

const SUMMARY_STATUS_ITEMS = [["PENDING", "Chờ xác nhận"], ["CONFIRMED", "Đã xác nhận"], ["SHIPPING", "Đang giao"]];
const ORDER_STEPS = [["PENDING", "Chờ xác nhận"], ["CONFIRMED", "Đã xác nhận"], ["SHIPPING", "Đang giao"], ["COMPLETED", "Hoàn tất"]];

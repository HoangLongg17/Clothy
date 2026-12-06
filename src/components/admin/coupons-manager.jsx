// src/components/admin/coupons-manager.jsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { friendlyError, privateApi } from "@/lib/private-client";

const EMPTY_FORM = {
  code: "",
  type: "PERCENT",
  value: "10",
  minSubtotal: "300000",
  maxDiscount: "50000",
  maxUses: "",
  startsAt: "",
  endsAt: "",
  active: true,
};

function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CouponsManager({ emulator }) {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | "NEW" | couponObj
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await privateApi(emulator, "/api/admin/coupons");
      setCoupons(data.items || []);
    } catch (err) {
      setFeedback({ type: "error", text: friendlyError(err) });
    } finally {
      setLoading(false);
    }
  }, [emulator]);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setEditing("NEW");
    setForm(EMPTY_FORM);
    setFeedback({ type: "", text: "" });
  }

  function openEdit(item) {
    setEditing(item);
    setForm({
      code: item.code,
      type: item.type,
      value: String(item.value),
      minSubtotal: String(item.minSubtotal ?? 0),
      maxDiscount: item.maxDiscount != null ? String(item.maxDiscount) : "",
      maxUses: item.maxUses != null ? String(item.maxUses) : "",
      startsAt: toLocalInput(item.startsAt),
      endsAt: toLocalInput(item.endsAt),
      active: item.active,
    });
    setFeedback({ type: "", text: "" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback({ type: "", text: "" });

    const payload = {
      type: form.type,
      value: Number(form.value),
      minSubtotal: form.minSubtotal === "" ? 0 : Number(form.minSubtotal),
      maxDiscount: form.type === "PERCENT" && form.maxDiscount !== "" ? Number(form.maxDiscount) : null,
      maxUses: form.maxUses !== "" ? Number(form.maxUses) : null,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      active: Boolean(form.active),
    };

    try {
      if (editing === "NEW") {
        await privateApi(emulator, "/api/admin/coupons", {
          method: "POST",
          body: { code: form.code, ...payload },
        });
        setFeedback({ type: "success", text: `Đã tạo mã giảm giá ${form.code.trim().toUpperCase()}.` });
      } else {
        await privateApi(emulator, `/api/admin/coupons/${encodeURIComponent(editing.code)}`, {
          method: "PATCH",
          body: { expectedRevision: editing.revision, ...payload },
        });
        setFeedback({ type: "success", text: `Đã cập nhật mã ${editing.code}.` });
      }
      setEditing(null);
      await load();
    } catch (err) {
      setFeedback({ type: "error", text: friendlyError(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="admin-heading">
        <span className="eyebrow">Quản trị</span>
        <div className="heading-actions">
          <div>
            <h1>Mã giảm giá</h1>
            <p>Quản lý điều kiện áp dụng và hạn mức sử dụng của từng mã.</p>
          </div>
          {!editing && (
            <button type="button" className="button" onClick={openCreate}>
              Tạo mã mới
            </button>
          )}
        </div>
      </div>

      {feedback.text && (
        <p className={feedback.type === "success" ? "form-success" : "form-alert"} role="status" style={{ marginBottom: 20 }}>
          {feedback.text}
        </p>
      )}

      {editing ? (
        <form className="detail-panel form-grid" onSubmit={handleSubmit}>
          <h2 className="wide">{editing === "NEW" ? "Tạo mã giảm giá" : `Chỉnh sửa ${editing.code}`}</h2>

          <div className="form-field">
            <label htmlFor="cp-code">Mã khuyến mãi</label>
            <input
              id="cp-code"
              type="text"
              required
              disabled={editing !== "NEW"}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="VD: LOP10"
            />
            <small>3–20 ký tự chữ hoa A–Z và số 0–9.</small>
          </div>

          <div className="form-field">
            <label htmlFor="cp-type">Kiểu giảm</label>
            <select
              id="cp-type"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            >
              <option value="PERCENT">Theo tỷ lệ (%)</option>
              <option value="FIXED">Số tiền cố định (₫)</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="cp-value">{form.type === "PERCENT" ? "Tỷ lệ (%)" : "Số tiền giảm (₫)"}</label>
            <input
              id="cp-value"
              type="number"
              min={1}
              max={form.type === "PERCENT" ? 100 : undefined}
              required
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="cp-min">Đơn tối thiểu (₫)</label>
            <input
              id="cp-min"
              type="number"
              min={0}
              required
              value={form.minSubtotal}
              onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })}
            />
          </div>

          {form.type === "PERCENT" && (
            <div className="form-field">
              <label htmlFor="cp-max">Giảm tối đa (₫)</label>
              <input
                id="cp-max"
                type="number"
                min={1}
                placeholder="Bỏ trống nếu không đặt trần"
                value={form.maxDiscount}
                onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })}
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="cp-uses">Giới hạn lượt dùng</label>
            <input
              id="cp-uses"
              type="number"
              min={1}
              placeholder="Bỏ trống nếu không giới hạn"
              value={form.maxUses}
              onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="cp-start">Thời điểm bắt đầu</label>
            <input
              id="cp-start"
              type="datetime-local"
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="cp-end">Thời điểm kết thúc</label>
            <input
              id="cp-end"
              type="datetime-local"
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="cp-active">Trạng thái</label>
            <select
              id="cp-active"
              value={form.active ? "1" : "0"}
              onChange={(e) => setForm({ ...form, active: e.target.value === "1" })}
            >
              <option value="1">Đang bật</option>
              <option value="0">Tắt</option>
            </select>
          </div>

          <div className="save-footer action-row">
            <button type="button" className="secondary-btn" onClick={() => setEditing(null)} disabled={saving}>
              Quay lại
            </button>
            <button type="submit" className="button" disabled={saving}>
              {saving ? "Đang lưu…" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      ) : loading ? (
        <p className="load-note">Đang tải danh sách mã giảm giá…</p>
      ) : (
        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Ưu đãi</th>
                <th>Tối thiểu</th>
                <th>Lượt đã dùng</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.code}>
                  <th scope="row">{c.code}</th>
                  <td>
                    {c.type === "PERCENT"
                      ? `${c.value}%${c.maxDiscount ? ` · tối đa ${c.maxDiscount.toLocaleString("vi-VN")} ₫` : ""}`
                      : `${c.value.toLocaleString("vi-VN")} ₫`}
                  </td>
                  <td>{c.minSubtotal.toLocaleString("vi-VN")} ₫</td>
                  <td>{c.maxUses != null ? `${c.usedCount} / ${c.maxUses}` : c.usedCount}</td>
                  <td>
                    <span className={c.active ? "state-badge positive" : "state-badge"}>
                      {c.active ? "Đang bật" : "Đã tắt"}
                    </span>
                  </td>
                  <td>
                    <button type="button" className="row-button" onClick={() => openEdit(c)}>
                      Chỉnh sửa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
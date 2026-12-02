"use client";

import { useCallback, useEffect, useState } from "react";
import { friendlyError } from "@/lib/private-client";
import { useSession } from "./session";
import { Feedback } from "./form-ui";

export function DataView({ paths, children }) {
  const { api, profile } = useSession();
  const key = JSON.stringify([profile.uid, paths]);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState(null);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const [, urls] = JSON.parse(key);
    Promise.all(urls.map((url) => api(url, { signal: controller.signal })))
      .then((values) => { if (!controller.signal.aborted) setState({ key, values }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ key, error: { message: friendlyError(err) } }); });
    return () => controller.abort();
  }, [key, api, version]);
  if (!state || state.key !== key) return <p className="load-note" role="status">Đang tải dữ liệu…</p>;
  if (state.error) return <div><Feedback error={state.error}/><button className="secondary-btn" onClick={reload}>Tải lại</button></div>;
  return children(state.values, reload);
}

export function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  async function save(work, message) {
    if (busy) return;
    setBusy(true); setError(null); setNotice("");
    try { await work(); setNotice(message || "Đã lưu thay đổi."); }
    catch (err) { setError({ field: err.field, code: err.code, message: friendlyError(err) }); }
    finally { setBusy(false); }
  }
  return { save, busy, error, notice };
}
export const dateText = (value) => value ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value)) : "—";

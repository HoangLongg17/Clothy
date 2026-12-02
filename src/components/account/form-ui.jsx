"use client";

import { useId } from "react";

export function Field({ name, label, error, hint, options, multiline, ...props }) {
  const id = useId();
  const bad = error?.field === name ? error.message : "";
  const control = { id, name, ...props, "aria-invalid": bad ? true : undefined,
    "aria-describedby": [hint && id + "-help", bad && id + "-error"].filter(Boolean).join(" ") || undefined };
  return <div className="form-field"><label htmlFor={id}>{label}</label>
    {options ? <select {...control}>{options.map(([key, value]) => <option value={key} key={key}>{value}</option>)}</select>
      : multiline ? <textarea rows={3} {...control} /> : <input {...control} />}
    {hint && <small id={id + "-help"}>{hint}</small>}
    {bad && <small className="field-error" role="alert" id={id + "-error"}>{bad}</small>}
  </div>;
}

export function Feedback({ message, error }) {
  if (error) return <p className="form-alert" role="alert">{error.message}</p>;
  return message ? <p className="form-success" role="status">{message}</p> : null;
}

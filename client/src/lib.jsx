import { useCallback, useEffect, useRef, useState } from "react";

export const store = {
  get: (key) => {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set: (key, value) => {
    try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private mode */ }
  },
};

export async function api(path, { method = "GET", body } = {}) {
  const token = store.get("token");
  const res = await fetch(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !path.startsWith("/auth/login")) {
    store.set("token", null);
    location.assign("/");
  }
  if (!res.ok) throw new Error(data.error || "The server could not be reached.");
  return data;
}

export function useLoad(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(
    () => api(path).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)),
    [path]
  );
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}

export function Page({ title, intro, action, error, loading, children }) {
  return (
    <>
      {(title || action) && (
        <header className="page-head">
          <div>
            <h1>{title}</h1>
            {intro && <p>{intro}</p>}
          </div>
          {action}
        </header>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !error ? <p className="muted">Loading…</p> : children}
    </>
  );
}

const LABELS = {
  pending: "Not started", in_progress: "In progress", submitted: "Awaiting marks",
  graded: "Graded", missed: "Missed", easy: "Easy", medium: "Medium", hard: "Hard",
};
export const Badge = ({ value }) => <span className={`badge ${value}`}>{LABELS[value] || value}</span>;

export const when = (value) =>
  new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function dueText(value) {
  const hours = (new Date(value) - Date.now()) / 36e5;
  if (hours < 0) return "Closed";
  if (hours < 24) return `Due in ${Math.max(1, Math.round(hours))} h`;
  return `Due in ${Math.round(hours / 24)} days`;
}

export function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone || ""}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="bars">
        {rows.map((r, i) => (
          <div className="bar" key={i}>
            <b>{r.value}</b>
            <div className="track"><i style={{ height: `${(r.value / max) * 100}%` }} /></div>
            <span>{r.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Modal({ title, onClose, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} className={wide ? "wide" : ""} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

export function downloadCsv(name, rows) {
  // A leading = + - @ would be run as a formula by spreadsheet apps, so it is neutralised.
  const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
  const csv = rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Ring({ value, size = 120, children, tone }) {
  return (
    <div className={`ring ${tone || ""}`} style={{ "--p": Math.max(0, Math.min(100, value)), width: size, height: size }}>
      <div className="ring-in">{children}</div>
    </div>
  );
}

export const Criteria = ({ items }) =>
  items?.length ? (
    <ul className="criteria">
      {items.map((c, i) => <li key={i}><span>{c.name}</span><b>{c.marks} marks</b></li>)}
    </ul>
  ) : null;

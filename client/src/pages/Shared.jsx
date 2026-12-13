import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, useLoad, Page, when } from "../lib";
import Icon from "../icons";

const DAY = 864e5;
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function Calendar() {
  const { data, error } = useLoad("/assignments");
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const byDay = useMemo(() => {
    const map = {};
    for (const a of data || []) (map[key(new Date(a.due_at))] ||= []).push(a);
    return map;
  }, [data]);
  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7)); // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * DAY + 36e5 * 0));
  const todayKey = key(new Date());
  const inMonth = (data || []).filter((a) => { const d = new Date(a.due_at); return d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear(); });
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const open = (a) => navigate(`/assignments?q=${encodeURIComponent(a.title)}`);

  return (
    <Page title="Calendar" intro="Every due date in one place." error={error} loading={!data}
      action={
        <div className="cal-nav">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="chevl" size={18} /></button>
          <strong>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</strong>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><Icon name="chevr" size={18} /></button>
          <button className="ghost" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
        </div>
      }>
      <div className="cal" role="grid" aria-label="Due dates">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="cal-dow" role="columnheader">{d}</div>)}
        {days.map((d) => {
          const items = byDay[key(d)] || [];
          return (
            <div key={d.toISOString()} role="gridcell" className={`cal-day ${d.getMonth() !== month.getMonth() ? "off" : ""} ${key(d) === todayKey ? "today" : ""}`}>
              <span className="cal-num">{d.getDate()}</span>
              {items.slice(0, 2).map((a) => <button key={a.id} className={`cal-chip ${a.difficulty}`} onClick={() => open(a)} title={a.title}>{a.title}</button>)}
              {items.length > 2 && <small className="muted">+{items.length - 2} more</small>}
              {items.length > 0 && <i className="cal-dots" aria-hidden="true">{items.slice(0, 3).map((a) => <b key={a.id} className={a.difficulty} />)}</i>}
            </div>
          );
        })}
      </div>
      <section className="panel">
        <h2>Due this month</h2>
        {inMonth.length ? (
          <ul className="feed">
            {inMonth.map((a) => (
              <li key={a.id}><span className={`swatch ${a.difficulty}`} /><span><strong>{a.title}</strong><small>{a.subject}</small></span><button className="ghost" onClick={() => open(a)}>{when(a.due_at)}</button></li>
            ))}
          </ul>
        ) : <p className="muted">Nothing is due this month.</p>}
      </section>
    </Page>
  );
}

export function Announcements({ user }) {
  const { data, error, reload } = useLoad("/announcements");
  const [form, setForm] = useState({ title: "", body: "" });
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const teacher = user.role !== "student";

  async function post(e) {
    e.preventDefault();
    setSaving(true); setFailure("");
    try { await api("/announcements", { method: "POST", body: form }); setForm({ title: "", body: "" }); await reload(); }
    catch (err) { setFailure(err.message); }
    setSaving(false);
  }
  async function remove(n) {
    if (!confirm(`Delete "${n.title}"?`)) return;
    try { await api(`/announcements/${n.id}`, { method: "DELETE" }); reload(); } catch (err) { setFailure(err.message); }
  }

  return (
    <Page title="Announcements" intro={teacher ? "Post news for every student." : "News from your teachers."} error={error || failure} loading={!data}>
      <div className={teacher ? "ann-grid" : ""}>
        {teacher && (
          <form className="panel" onSubmit={post}>
            <h2>New announcement</h2>
            <label>Title<input required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label>Message<textarea required rows={5} maxLength={3000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></label>
            <button className="primary" disabled={saving}>Post to all students</button>
          </form>
        )}
        <div className="ann-list">
          {(data || []).map((n) => (
            <article className="panel ann" key={n.id}>
              <header><h3>{n.title}</h3>{teacher && <button className="icon-btn danger" onClick={() => remove(n)} aria-label={`Delete ${n.title}`}><Icon name="trash" size={16} /></button>}</header>
              <p className="instructions">{n.body}</p>
              <small className="muted">{n.author} · {when(n.created_at)}</small>
            </article>
          ))}
          {data && !data.length && <p className="muted">No announcements yet.</p>}
        </div>
      </div>
    </Page>
  );
}

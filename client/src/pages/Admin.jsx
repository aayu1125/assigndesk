import { useState } from "react";
import { api, useLoad, Page, Modal, when } from "../lib";
import Icon from "../icons";

const ROLES = { student: "Student", admin: "Teacher", superadmin: "Administrator" };

function PersonForm({ person, isMe, onClose, onSaved }) {
  const [form, setForm] = useState({ name: person?.name || "", email: person?.email || "", role: person?.role || "student", active: person?.active ?? true, password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const body = { ...form }; if (!body.password) delete body.password;
      await api(person ? `/users/${person.id}` : "/users", { method: person ? "PUT" : "POST", body });
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <Modal title={person ? "Edit person" : "Add person"} onClose={onClose}>
      <form onSubmit={save}>
        {error && <p className="alert" role="alert">{error}</p>}
        <label>Full name<input required maxLength={100} value={form.name} onChange={set("name")} /></label>
        <label>Email<input required type="email" value={form.email} onChange={set("email")} /></label>
        <label>Role
          <select value={form.role} onChange={set("role")} disabled={isMe}>
            {Object.entries(ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>{person ? "New password (leave empty to keep the old one)" : "Password"}
          <input type="text" minLength={8} required={!person} value={form.password} onChange={set("password")} autoComplete="off" placeholder="At least 8 characters" />
        </label>
        {person && <label className="check"><input type="checkbox" checked={form.active} onChange={set("active")} disabled={isMe} />Account is on (they can sign in)</label>}
        <div className="row-actions">
          <button className="primary" disabled={busy}>{person ? "Save changes" : "Add person"}</button>
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

export function People({ user }) {
  const { data, error, reload } = useLoad("/users");
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // null, "new" or a person
  const list = data || [];
  const count = (r) => list.filter((p) => r === "all" || p.role === r).length;
  const shown = list.filter((p) => (tab === "all" || p.role === tab) && `${p.name} ${p.email}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <Page title="People" intro="Add and edit every student, teacher and administrator." error={error} loading={!data}
      action={<button className="primary" onClick={() => setEditing("new")}><Icon name="plus" size={16} /> Add person</button>}>
      <div className="filters">
        <div className="tabs" role="tablist">
          {[["all", "Everyone"], ["student", "Students"], ["admin", "Teachers"], ["superadmin", "Administrators"]].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} ({count(k)})</button>
          ))}
        </div>
        <input className="search" placeholder="Search name or email" aria-label="Search people" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Last sign-in</th><th>Status</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.name}</strong><small>{p.email}</small></td>
                <td><span className="badge">{ROLES[p.role]}</span></td>
                <td>{p.last_login ? when(p.last_login) : "Never"}</td>
                <td><span className={`badge ${p.active ? "graded" : "missed"}`}>{p.active ? "On" : "Off"}</span></td>
                <td className="actions"><button className="ghost" onClick={() => setEditing(p)}><Icon name="edit" size={15} /> Edit</button></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={5} className="muted">No one matches.</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <PersonForm person={editing === "new" ? null : editing} isMe={editing !== "new" && editing.id === user.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </Page>
  );
}

export function Subjects() {
  const { data, error, reload } = useLoad("/subjects");
  const [name, setName] = useState("");
  const [rename, setRename] = useState(null); // { id, name }
  const [failure, setFailure] = useState("");

  const run = async (fn) => { setFailure(""); try { await fn(); await reload(); } catch (e) { setFailure(e.message); } };
  const add = (e) => { e.preventDefault(); run(async () => { await api("/subjects", { method: "POST", body: { name } }); setName(""); }); };

  return (
    <Page title="Subjects" intro="Teachers pick from this list when they create an assignment." error={error || failure} loading={!data}>
      <form className="panel add-subject" onSubmit={add}>
        <label>New subject<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: English" /></label>
        <button className="primary">Add subject</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Subject</th><th>Assignments</th><th /></tr></thead>
          <tbody>
            {(data || []).map((s) => (
              <tr key={s.id}>
                <td>
                  {rename?.id === s.id ? (
                    <form className="inline-edit" onSubmit={(e) => { e.preventDefault(); run(async () => { await api(`/subjects/${s.id}`, { method: "PUT", body: { name: rename.name } }); setRename(null); }); }}>
                      <input autoFocus required maxLength={80} value={rename.name} onChange={(e) => setRename({ id: s.id, name: e.target.value })} aria-label="Subject name" />
                      <button className="primary">Save</button><button type="button" className="ghost" onClick={() => setRename(null)}>Cancel</button>
                    </form>
                  ) : <strong>{s.name}</strong>}
                </td>
                <td>{s.assignments}</td>
                <td className="actions">
                  <button className="ghost" onClick={() => setRename({ id: s.id, name: s.name })}>Rename</button>
                  <button className="ghost danger" disabled={s.assignments > 0} title={s.assignments ? "Used by assignments. Rename it instead." : "Delete"}
                    onClick={() => confirm(`Delete "${s.name}"?`) && run(() => api(`/subjects/${s.id}`, { method: "DELETE" }))}>Delete</button>
                </td>
              </tr>
            ))}
            {data && !data.length && <tr><td colSpan={3} className="muted">No subjects yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

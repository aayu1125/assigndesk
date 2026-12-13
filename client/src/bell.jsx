import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, when } from "./lib";
import Icon from "./icons";

// The bell: shows what happened (submissions, marks, new work, new people) and opens the right page.
export function Bell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const load = useCallback(() => api("/notifications").then(setData).catch(() => {}), []);
  useEffect(() => { load(); }, [location.pathname, load]);
  useEffect(() => { const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("mousedown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("mousedown", away); removeEventListener("keydown", esc); };
  }, [open]);

  async function go(n) {
    setOpen(false);
    if (!n.read) { await api("/notifications/read", { method: "POST", body: { id: n.id } }).catch(() => {}); load(); }
    navigate(n.link);
  }
  async function readAll() { await api("/notifications/read", { method: "POST", body: {} }).catch(() => {}); load(); }

  return (
    <div className="bell-wrap" ref={box}>
      <button className="icon-btn bell" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true"
        aria-label={data.unread ? `Notifications, ${data.unread} new` : "Notifications"}>
        <Icon name="bell" size={19} />{data.unread > 0 && <b>{data.unread > 9 ? "9+" : data.unread}</b>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <header><strong>Notifications</strong><button className="link" onClick={readAll} disabled={!data.unread}>Mark all as read</button></header>
          <ul>
            {data.items.map((n) => (
              <li key={n.id}>
                <button className={n.read ? "" : "unread"} onClick={() => go(n)}>
                  <i aria-hidden="true" />
                  <span><strong>{n.title}</strong>{n.body && <small>{n.body}</small>}<small className="when">{when(n.created_at)}</small></span>
                </button>
              </li>
            ))}
            {!data.items.length && <li className="muted pad">Nothing yet. Important things will show up here.</li>}
          </ul>
          <Link to="/announcements" className="bell-foot" onClick={() => setOpen(false)}>All announcements</Link>
        </div>
      )}
    </div>
  );
}

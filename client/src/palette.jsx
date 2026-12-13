import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./lib";
import Icon from "./icons";

export function Palette({ pages, onClose }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [sel, setSel] = useState(0);

  useEffect(() => { ref.current.showModal(); api("/assignments").then(setAssignments).catch(() => {}); }, []);

  const needle = q.trim().toLowerCase();
  const items = [
    ...pages.filter(([, label]) => label.toLowerCase().includes(needle)).map(([to, label, icon]) => ({ key: to, label, hint: "Page", icon, to })),
    ...assignments.filter((a) => needle && `${a.title} ${a.subject}`.toLowerCase().includes(needle)).slice(0, 6)
      .map((a) => ({ key: `a${a.id}`, label: a.title, hint: a.subject, icon: "book", to: `/assignments?q=${encodeURIComponent(a.title)}` })),
  ];
  useEffect(() => setSel(0), [q]);
  const go = (item) => { if (item) { navigate(item.to); onClose(); } };

  return (
    <dialog ref={ref} className="palette" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="palette-in">
        <label className="palette-input"><Icon name="search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages and assignments" aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Enter") go(items[sel]);
            }} />
        </label>
        <ul className="palette-list">
          {items.map((it, i) => (
            <li key={it.key}><button className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(it)}><Icon name={it.icon} size={18} /><span>{it.label}</span><small>{it.hint}</small></button></li>
          ))}
          {!items.length && <li className="muted pad">Nothing found.</li>}
        </ul>
      </div>
    </dialog>
  );
}

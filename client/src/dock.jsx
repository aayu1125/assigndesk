import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, store, useLoad } from "./lib";
import Icon from "./icons";

export const DockCtx = createContext({ dock: { open: false, provider: "" }, setDock: () => {} });
export const useDock = () => useContext(DockCtx);

// Each AI gets its own colour and initial. These are simple badges, not the companies' logos.
const LOOK = {
  gemini: ["G", "#7a5cff"],
  deepseek: ["D", "#1f78d1"],
  openai: ["C", "#1c9f77"],
  claude: ["A", "#c4673f"],
};
const SITES = [
  ["ChatGPT", "https://chatgpt.com/"],
  ["DeepSeek", "https://chat.deepseek.com/"],
  ["Gemini", "https://gemini.google.com/"],
];

export const Orb = ({ id, size = 34 }) => (
  <span className="orb-badge" style={{ background: LOOK[id]?.[1] || "#555", width: size, height: size, fontSize: size * 0.44 }} aria-hidden="true">
    {LOOK[id]?.[0] || "?"}
  </span>
);

function loadChats(userId) {
  try { return JSON.parse(store.get(`chats:${userId}`) || "{}"); } catch { return {}; }
}

export function AiDock({ user }) {
  const { dock, setDock } = useDock();
  const location = useLocation();
  const status = useLoad("/ai/status");
  const [chats, setChats] = useState(() => loadChats(user.id));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const end = useRef(null);
  const reload = status.reload;

  // Re-check whether the AI is switched off for an open timed assignment.
  useEffect(() => { reload(); }, [location.pathname, dock.open, reload]);
  useEffect(() => {
    const again = () => reload();
    addEventListener("ai-status", again);
    const timer = setInterval(again, 20000);
    return () => { removeEventListener("ai-status", again); clearInterval(timer); };
  }, [reload]);
  useEffect(() => {
    const trimmed = Object.fromEntries(Object.entries(chats).map(([k, v]) => [k, v.slice(-30)]));
    store.set(`chats:${user.id}`, JSON.stringify(trimmed));
  }, [chats, user.id]);

  const providers = status.data?.providers || [];
  const current = providers.find((p) => p.id === dock.provider && p.enabled)?.id || status.data?.default || "";
  const label = providers.find((p) => p.id === current)?.label || "AI";
  const messages = chats[current] || [];
  const locked = Boolean(status.data?.locked);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length, busy, dock.open]);
  useEffect(() => { setError(""); setNote(""); }, [current]);

  async function send(content) {
    if (!content.trim() || busy || !current || locked) return;
    const id = current;
    const history = [...(chats[id] || []), { role: "user", content }];
    setChats((c) => ({ ...c, [id]: history }));
    setInput("");
    setBusy(id);
    setError("");
    try {
      const { reply } = await api("/ai/chat", {
        method: "POST",
        body: { provider: id, messages: history.map(({ role, content }) => ({ role, content })) },
      });
      setChats((c) => ({ ...c, [id]: [...history, { role: "assistant", content: reply }] }));
    } catch (e) {
      setError(e.message);
      setChats((c) => ({ ...c, [id]: history.slice(0, -1) }));
      setInput(content);
      if (/turned the AI helper off/.test(e.message)) reload();
    }
    setBusy("");
  }

  async function copyQuestion() {
    const text = input.trim() || [...messages].reverse().find((m) => m.role === "user")?.content || "";
    if (!text) return setNote("Type a question first.");
    try { await navigator.clipboard.writeText(text); setNote("Copied. Paste it on the website."); }
    catch { setNote("Could not copy. Select the text and copy it yourself."); }
  }

  const pick = (id) => setDock({ open: true, provider: id });
  const off = status.data && !status.data.enabled;

  return (
    <>
      <nav className="rail" aria-label="AI helpers">
        <span className="rail-title" title="AI helpers"><Icon name="spark" size={18} /></span>
        {providers.map((p) => (
          <button key={p.id} className={`rail-btn ${dock.open && current === p.id ? "on" : ""}`} disabled={!p.enabled && false}
            onClick={() => (dock.open && current === p.id ? setDock({ ...dock, open: false }) : pick(p.id))}
            title={`${p.label}${p.enabled ? "" : " (not set up)"}`} aria-label={`${p.label}${p.enabled ? "" : ", not set up"}`} aria-pressed={dock.open && current === p.id}>
            <Orb id={p.id} />
            {!p.enabled && <i className="dot-off" />}
          </button>
        ))}
      </nav>
      <button className="fab" onClick={() => setDock({ ...dock, open: !dock.open })} aria-label="AI helper"><Icon name="spark" size={22} /></button>

      <aside className={`dock-panel ${dock.open ? "open" : ""}`} aria-label="AI helper" aria-hidden={!dock.open}>
        <header className="dock-head">
          <div className="dock-title"><Orb id={current} size={26} /><strong>{label}</strong></div>
          <div className="dock-tabs" role="tablist" aria-label="Choose an AI">
            {providers.map((p) => (
              <button key={p.id} role="tab" aria-selected={current === p.id} className={current === p.id ? "on" : ""} disabled={!p.enabled} onClick={() => pick(p.id)} tabIndex={dock.open ? 0 : -1}>
                <Orb id={p.id} size={18} />{p.label}
              </button>
            ))}
          </div>
          <button className="icon-btn" onClick={() => setChats((c) => ({ ...c, [current]: [] }))} title="New chat" aria-label="New chat" disabled={!messages.length} tabIndex={dock.open ? 0 : -1}><Icon name="plus" size={18} /></button>
          <button className="icon-btn" onClick={() => setDock({ ...dock, open: false })} title="Close" aria-label="Close AI helper" tabIndex={dock.open ? 0 : -1}><Icon name="close" size={18} /></button>
        </header>

        <div className="dock-body" aria-live="polite">
          {locked && <p className="notice"><Icon name="lock" size={16} /> The AI helper is off while you work on an assignment where your teacher did not allow it. It comes back when you submit.</p>}
          {off && <p className="notice">No AI is set up yet. Your teacher needs to add a key on the server.</p>}
          {!messages.length && !off && (
            <div className="dock-empty">
              <Orb id={current} size={46} />
              <h3>Ask {label}</h3>
              <p>Get hints, explanations and examples. It will not write your answer for you.</p>
              <div className="chips col">
                {["Explain this topic in simple words", "Give me an example I can follow", "Check my plan before I write"].map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={locked || !current}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.content}</div>)}
          {busy === current && <div className="msg assistant muted">{label} is thinking…</div>}
          <div ref={end} />
        </div>

        <footer className="dock-foot">
          {error && <p className="alert" role="alert">{error}</p>}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <textarea rows={1} value={input} maxLength={4000} aria-label={`Message ${label}`} disabled={locked || !current}
              placeholder={locked ? "AI is off for this assignment" : `Message ${label}`}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
            <button className="primary icon-btn" disabled={locked || !current || busy || !input.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
          </form>
          <details className="web-fallback">
            <summary>Prefer the AI websites?</summary>
            <p className="muted">These sites cannot open inside this page, so they open in a new tab. Copy your question first.</p>
            <div className="chips">
              <button type="button" onClick={copyQuestion}><Icon name="copy" size={14} /> Copy my question</button>
              {SITES.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer">{name} <Icon name="ext" size={13} /></a>)}
            </div>
            {note && <p className="muted" role="status">{note}</p>}
          </details>
        </footer>
      </aside>
    </>
  );
}

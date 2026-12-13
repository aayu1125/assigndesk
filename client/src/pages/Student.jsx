import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, useLoad, Page, Badge, Stat, Ring, Criteria, Modal, when, dueText } from "../lib";
import { useDock, Orb } from "../dock";
import Icon from "../icons";

const done = (a) => a.status === "submitted" || a.status === "graded";
const open = (a) => a.status === "pending" || a.status === "in_progress";
const kind = (a) => (a.type === "mcq" ? `Quiz · ${a.question_count} questions` : a.criteria.length ? "Written · criteria" : "Written");

function Card({ a }) {
  const navigate = useNavigate();
  const [details, setDetails] = useState(false);
  const meta = (
    <div className="meta">
      <span>{kind(a)}</span><span>{a.time_limit_minutes} min</span><span>{a.marks == null ? `${a.max_marks} marks` : `${a.marks}/${a.max_marks}`}</span>
    </div>
  );
  return (
    <article className={`card ${a.difficulty}`}>
      <div className="card-top"><span>{a.subject}</span><Badge value={a.status} /></div>
      <h3>{a.title}</h3>
      <p className="clamp">{a.description}</p>
      {meta}
      <small className="due">{open(a) ? `${dueText(a.due_at)} · ${when(a.due_at)}` : `Due ${when(a.due_at)}`}</small>
      {a.status === "pending" && <button className="primary" onClick={() => setDetails(true)}>View details</button>}
      {a.status === "in_progress" && <button className="primary" onClick={() => navigate(`/attempt/${a.id}`)}>Resume</button>}
      {done(a) && <Link className="button ghost" to="/results">View result</Link>}
      {details && (
        <Modal title={a.title} onClose={() => setDetails(false)}>
          <div className="details">
            {meta}
            <p className="instructions">{a.description}</p>
            {a.criteria.length > 0 && <><h3>How it is marked</h3><Criteria items={a.criteria} /></>}
            {a.type === "mcq" && <p className="muted">Each question shows its marks. You get your score as soon as you submit.</p>}
            {a.type === "written" && !a.criteria.length && <p className="muted">No marking criteria. After you submit, you can ask AI for an estimated score.</p>}
            <p><strong>You get one attempt. The timer cannot be paused.</strong></p>
            <div className="row-actions">
              <button className="primary big" onClick={() => navigate(`/attempt/${a.id}`)}>Start timer</button>
              <button className="ghost" onClick={() => setDetails(false)}>Not yet</button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}

export function Home({ user }) {
  const { data, error } = useLoad("/assignments");
  const news = useLoad("/announcements");
  const announcements = news.data;
  const { dock, setDock } = useDock();
  const list = data || [];
  const graded = list.filter((a) => a.status === "graded");
  const average = graded.length ? Math.round(graded.reduce((s, a) => s + (a.marks / a.max_marks) * 100, 0) / graded.length) : null;
  const completed = list.filter(done).length;
  const todo = list.filter(open);
  const percent = list.length ? Math.round((completed / list.length) * 100) : 0;
  const week = todo.filter((a) => new Date(a.due_at) - Date.now() < 7 * 864e5);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <Page error={error} loading={!data}>
      <section className="hero">
        <div>
          <h1>{greeting}, {user.name.split(" ")[0]}</h1>
          <p>{todo.length ? `${todo.length} assignment${todo.length === 1 ? "" : "s"} to do${week.length ? `, ${week.length} due this week.` : "."}` : "You are all caught up."}</p>
          <div className="hero-actions">
            <Link className="button light" to="/assignments">See assignments</Link>
            <button className="outline" onClick={() => setDock({ ...dock, open: true })}><Icon name="spark" size={16} /> Open AI helper</button>
          </div>
        </div>
        <Ring value={percent} size={130} tone="onhero"><b>{percent}%</b><small>completed</small></Ring>
      </section>
      <div className="stats">
        <Stat label="To do" value={todo.length} tone="warm" />
        <Stat label="Submitted" value={completed} />
        <Stat label="Graded" value={graded.length} />
        <Stat label="Average mark" value={average == null ? "–" : `${average}%`} />
      </div>
      <div className="home-grid">
        <div>
          <h2>Due next</h2>
          {todo.length ? <div className="cards tight">{todo.slice(0, 4).map((a) => <Card key={a.id} a={a} />)}</div> : <p className="muted">Nothing is waiting. New assignments will appear here.</p>}
        </div>
        <aside className="panel">
          <h2>Announcements</h2>
          {(announcements || []).slice(0, 3).map((n) => (
            <div className="mini-ann" key={n.id}><strong>{n.title}</strong><small>{n.author} · {when(n.created_at)}</small></div>
          ))}
          {announcements && !announcements.length && <p className="muted">Nothing new.</p>}
          <Link className="button ghost" to="/announcements">All announcements</Link>
        </aside>
      </div>
    </Page>
  );
}

export function MyAssignments() {
  const { data, error } = useLoad("/assignments");
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") || "");
  const [filter, setFilter] = useState("all");
  const filters = { all: () => true, todo: open, submitted: done, missed: (a) => a.status === "missed" };
  const rows = (data || []).filter((a) => filters[filter](a) && `${a.title} ${a.subject}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <Page title="Assignments" intro="Open one to see the instructions and how it is marked." error={error} loading={!data}>
      <div className="filters">
        <input className="search" type="search" placeholder="Search title or subject" aria-label="Search assignments" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="tabs">
          {[["all", "All"], ["todo", "To do"], ["submitted", "Submitted"], ["missed", "Missed"]].map(([key, label]) => (
            <button key={key} className={filter === key ? "on" : ""} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
      </div>
      {rows.length ? <div className="cards">{rows.map((a) => <Card key={a.id} a={a} />)}</div> : <p className="muted">No assignments match.</p>}
    </Page>
  );
}

export function Attempt() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [answer, setAnswer] = useState("");
  const [url, setUrl] = useState("");
  const [choices, setChoices] = useState({});
  const [left, setLeft] = useState(null);
  const [saved, setSaved] = useState("Your work saves automatically.");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const dirty = useRef(false);
  const endsAt = useRef(0);

  useEffect(() => {
    api(`/assignments/${id}/start`, { method: "POST" })
      .then((d) => {
        // Count from the server's remaining time, so a wrong computer clock does not matter.
        endsAt.current = Date.now() + d.seconds_left * 1000;
        setLeft(d.seconds_left);
        setAnswer(d.attempt.answer);
        setUrl(d.attempt.answer_link);
        setChoices(d.attempt.choices || {});
        setData(d);
        window.dispatchEvent(new Event("ai-status")); // the timer is running now, so the AI helper may need to lock
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!data) return;
    const timer = setInterval(() => setLeft(Math.max(0, Math.round((endsAt.current - Date.now()) / 1000))), 500);
    return () => clearInterval(timer);
  }, [data]);

  // Save 1.5 seconds after the last change.
  useEffect(() => {
    if (!data || !dirty.current || sending) return;
    const timer = setTimeout(() => {
      api(`/attempts/${data.attempt.id}/draft`, { method: "PUT", body: { answer, answer_link: url, choices } })
        .then(() => setSaved(`Saved at ${new Date().toLocaleTimeString()}`))
        .catch((e) => setSaved(`Not saved: ${e.message}`));
    }, 1500);
    return () => clearTimeout(timer);
  }, [answer, url, choices, data, sending]);

  async function submit() {
    setSending(true);
    setError("");
    try {
      await api(`/attempts/${data.attempt.id}/submit`, { method: "POST", body: { answer, answer_link: url, choices } });
      navigate("/results");
    } catch (e) {
      setError(e.message);
      setSending(false);
    }
  }

  // Send the work when the clock reaches zero.
  useEffect(() => {
    if (left === 0 && data) submit();
  }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const a = data?.assignment;
  const mcq = a?.type === "mcq";
  const answered = Object.keys(choices).length;
  const empty = mcq ? !answered : !answer.trim() && !url;
  const clock = left == null ? "" : [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const pick = (i, j) => { dirty.current = true; setChoices({ ...choices, [i]: j }); };
  const edit = (set) => (e) => { dirty.current = true; set(e.target.value); };

  return (
    <Page title={a?.title || "Assignment"} intro={a?.subject} error={error} loading={!data}
      action={data && (
        <Ring value={(left / data.total_seconds) * 100} size={96} tone={left < 300 ? "low" : ""}>
          <b role="timer" className="clock-text">{clock}</b>
        </Ring>
      )}>
      {data && (
        <div className="attempt">
          <div className="panel">
            <p className="instructions">{a.description}</p>
            {mcq ? (
              <>
                <p className="muted">{answered} of {a.questions.length} answered. {saved}</p>
                {a.questions.map((q, i) => (
                  <fieldset className="mcq" key={i}>
                    <legend>{i + 1}. {q.q} <small>({q.marks} mark{q.marks === 1 ? "" : "s"})</small></legend>
                    {q.options.map((o, j) => (
                      <label key={j} className={`choice ${choices[i] === j ? "on" : ""}`}>
                        <input type="radio" name={`q${i}`} checked={choices[i] === j} onChange={() => pick(i, j)} />{o}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </>
            ) : (
              <>
                <label>Your answer<textarea rows={14} value={answer} onChange={edit(setAnswer)} maxLength={20000} /></label>
                <p className="muted">{answer.trim() ? answer.trim().split(/\s+/).length : 0} words. {saved}</p>
                <label>Answer link (GitHub, Drive and so on; optional)<input type="url" value={url} onChange={edit(setUrl)} /></label>
              </>
            )}
            <button className="primary big" disabled={sending || empty} onClick={() => confirm("Submit now? You cannot change it afterwards.") && submit()}>
              Submit assignment
            </button>
          </div>
          <aside className="panel side">
            <h2>Marking</h2>
            <p className="muted">Total: {a.max_marks} marks</p>
            {mcq && <p>Each question shows its marks. You get your score as soon as you submit.</p>}
            {!mcq && a.criteria.length > 0 && <Criteria items={a.criteria} />}
            <p className={`ai-flag ${a.ai_allowed ? "yes" : "no"}`}><Icon name={a.ai_allowed ? "spark" : "lock"} size={16} /> {a.ai_allowed ? "AI helper allowed. Open it from the right edge." : "AI helper is off for this assignment."}</p>
            {!mcq && !a.criteria.length && <p>No set criteria. After you submit you can ask AI for an estimated score. Your answer is then locked, which it already is once submitted.</p>}
          </aside>
        </div>
      )}
    </Page>
  );
}

function Prediction({ a, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const p = a.prediction;
  async function run() {
    setBusy(true);
    setError("");
    try { await api(`/ai/predict/${a.attempt_id}`, { method: "POST" }); onDone(); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  if (p)
    return (
      <div className="ai-box">
        <strong>AI estimate: {p.score}/{a.max_marks}</strong>
        <p>{p.summary}</p>
        {p.strengths.length > 0 && <><b>Strong points</b><ul>{p.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></>}
        {p.improve.length > 0 && <><b>To improve</b><ul>{p.improve.map((s, i) => <li key={i}>{s}</li>)}</ul></>}
        <small className="muted">An estimate by AI, not your teacher's mark. Your submitted answer cannot be changed.</small>
      </div>
    );
  if (a.status !== "submitted" || a.type !== "written" || a.criteria.length || !a.answer.trim()) return null;
  return (
    <div className="ai-box">
      <strong>Curious how this might score?</strong>
      <p>Ask AI for an estimate. Your answer is already submitted and will not change.</p>
      <button className="primary" onClick={run} disabled={busy}>{busy ? "Estimating…" : "Estimate my score"}</button>
      {error && <p className="alert" role="alert">{error}</p>}
    </div>
  );
}

function Result({ a, reload }) {
  const pct = a.marks == null ? 0 : Math.round((a.marks / a.max_marks) * 100);
  return (
    <details className="result" open={a.status === "graded" || a.status === "submitted"}>
      <summary>
        <span><strong>{a.title}</strong><small>Submitted {when(a.submitted_at)}</small></span>
        <Badge value={a.status} />
        <b>{a.marks == null ? "–" : `${a.marks}/${a.max_marks}`}</b>
      </summary>
      {a.marks != null && (
        <div className="score-reveal">
          <Ring value={pct} size={110}><b>{pct}%</b></Ring>
          <div><strong>{a.marks} out of {a.max_marks}</strong><p className="muted">{pct >= 80 ? "Excellent work." : pct >= 50 ? "Good effort." : "Read the feedback and try the next one with these notes."}</p></div>
        </div>
      )}
      {a.criteria.length > 0 && (
        <table className="mini">
          <thead><tr><th>Criterion</th><th>Marks</th></tr></thead>
          <tbody>
            {a.criteria.map((c, i) => <tr key={i}><td>{c.name}</td><td>{a.criteria_marks ? `${a.criteria_marks[i]}/${c.marks}` : `${c.marks} available`}</td></tr>)}
          </tbody>
        </table>
      )}
      {a.type === "mcq" ? (
        <ol className="review-q">
          {a.questions.map((q, i) => {
            const mine = a.choices[i];
            const known = q.answer != null;
            return (
              <li key={i} className={!known ? "" : mine === q.answer ? "right" : "wrong"}>
                <strong>{q.q}</strong>
                <small>You chose: {mine == null ? "no answer" : q.options[mine]}{known && mine !== q.answer ? `. Correct: ${q.options[q.answer]}` : ""}</small>
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          <div className="answer">{a.answer || "No written answer."}</div>
          {a.answer_link && <p><a href={a.answer_link} target="_blank" rel="noreferrer">Open submitted link</a></p>}
        </>
      )}
      {a.feedback && <div className="ai-box"><strong>Teacher feedback</strong><p>{a.feedback}</p></div>}
      {a.type === "written" && <Prediction a={a} onDone={reload} />}
      {a.status === "submitted" && <p className="muted">Waiting for your teacher to mark this.</p>}
    </details>
  );
}

export function Results() {
  const { data, error, reload } = useLoad("/assignments");
  const rows = (data || []).filter(done);
  return (
    <Page title="My results" intro="Your submitted work, marks and feedback." error={error} loading={!data}>
      {!rows.length && <p className="muted">You have not submitted anything yet.</p>}
      {rows.map((a) => <Result key={a.id} a={a} reload={reload} />)}
    </Page>
  );
}

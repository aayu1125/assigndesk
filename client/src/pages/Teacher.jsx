import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Icon from "../icons";
import { api, useLoad, Page, Badge, Stat, Bars, Modal, Ring, Criteria, when, downloadCsv } from "../lib";

const DETECTORS = [
  ["GPTZero", "https://gptzero.me/"],
  ["Copyleaks", "https://copyleaks.com/ai-content-detector"],
  ["ZeroGPT", "https://www.zerogpt.com/"],
  ["QuillBot", "https://quillbot.com/ai-content-detector"],
  ["Sapling", "https://sapling.ai/ai-content-detector"],
];

export function Overview({ user }) {
  const { data, error } = useLoad("/insights/overview");
  const t = data?.totals;
  return (
    <Page error={error} loading={!data}>
      {data && (
        <>
          <section className="hero">
            <div>
              <h1>Hello, {user.name.split(" ")[0]}</h1>
              <p>{t.to_grade ? `${t.to_grade} submission${t.to_grade === 1 ? " is" : "s are"} waiting for your marks.` : "Everything is marked. Nice work."}</p>
              <div className="hero-actions">
                <Link className="button light" to="/submissions">Mark submissions</Link>
                <Link className="button outline" to="/assignments">New assignment</Link>
              </div>
            </div>
            <Ring value={t.average ?? 0} size={130} tone="onhero"><b>{t.average == null ? "–" : `${t.average}%`}</b><small>class average</small></Ring>
          </section>
          <div className="stats">
            <Stat label="Waiting to be marked" value={t.to_grade} tone="warm" />
            <Stat label="Submissions" value={t.submissions} />
            <Stat label="Assignments" value={t.assignments} />
            <Stat label="Students" value={t.students} />
          </div>
          <div className="two">
            <Bars title="Submissions, last 7 days" rows={data.daily} />
            <Bars title="Marks spread (%)" rows={data.grades} />
          </div>
          <section className="panel">
            <h2>Recent activity</h2>
            {data.recent.length ? (
              <ul className="feed">
                {data.recent.map((r) => (
                  <li key={r.id}>
                    <span className="avatar sm">{r.student[0]}</span>
                    <span><strong>{r.student}</strong> submitted {r.title}<small>{when(r.submitted_at)}</small></span>
                    <Badge value={r.status} />
                  </li>
                ))}
              </ul>
            ) : <p className="muted">Nothing submitted yet.</p>}
          </section>
        </>
      )}
    </Page>
  );
}

const toLocalInput = (value) => {
  const d = value ? new Date(value) : new Date(Date.now() + 7 * 864e5);
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
};

const blankQuestion = () => ({ q: "", options: ["", ""], answer: 0, marks: 1 });

function AssignmentForm({ item, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: item.title || "", subject: item.subject || "", description: item.description || "",
    difficulty: item.difficulty || "medium", time_limit_minutes: item.time_limit_minutes || 60,
    max_marks: item.max_marks || 100, due_at: toLocalInput(item.due_at), type: item.type || "written",
    show_answers: item.show_answers ?? true, ai_allowed: item.ai_allowed ?? false,
  });
  const [criteria, setCriteria] = useState(item.criteria || []);
  const [questions, setQuestions] = useState(item.questions?.length ? item.questions : [blankQuestion()]);
  const [error, setError] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const subjects = useLoad("/subjects");
  const names = (subjects.data || []).map((s) => s.name);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (subjects.data && !subjects.data.length && !form.subject) setAdding(true); }, [subjects.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const bind = (name) => ({ value: form[name], onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })), required: true });
  const mcq = form.type === "mcq";
  const total = mcq ? questions.reduce((s, q) => s + Number(q.marks || 0), 0) : criteria.length ? criteria.reduce((s, c) => s + Number(c.marks || 0), 0) : Number(form.max_marks);

  const setQ = (i, patch) => setQuestions((qs) => qs.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  const setOption = (i, j, value) => setQ(i, { options: questions[i].options.map((o, n) => (n === j ? value : o)) });
  const removeOption = (i, j) => setQ(i, { options: questions[i].options.filter((_, n) => n !== j), answer: Math.max(0, questions[i].answer - (j <= questions[i].answer ? 1 : 0)) });

  async function draft() {
    setError("");
    setDrafting(true);
    try {
      const { reply } = await api("/ai/draft", { method: "POST", body: { topic: form.title, subject: form.subject } });
      setForm((f) => ({ ...f, description: reply }));
    } catch (e) { setError(e.message); }
    setDrafting(false);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api(item.id ? `/assignments/${item.id}` : "/assignments", {
        method: item.id ? "PUT" : "POST",
        body: { ...form, due_at: new Date(form.due_at).toISOString(), criteria, questions: mcq ? questions : [] },
      });
      onSaved();
    } catch (e) { setError(e.message); setSaving(false); }
  }

  return (
    <Modal title={item.id ? "Edit assignment" : "New assignment"} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="seg" role="tablist" aria-label="Assignment type">
          {[["written", "Written answer"], ["mcq", "Multiple choice"]].map(([key, label]) => (
            <button type="button" role="tab" aria-selected={form.type === key} key={key} className={form.type === key ? "on" : ""} onClick={() => setForm((f) => ({ ...f, type: key }))}>{label}</button>
          ))}
        </div>
        <label>Title<input {...bind("title")} maxLength={200} /></label>
        <div className="row">
          <label>Subject
            {adding ? (
              <span className="inline-add">
                <input autoFocus required maxLength={80} placeholder="New subject name" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
                {names.length > 0 && <button type="button" className="ghost" onClick={() => { setAdding(false); setForm((f) => ({ ...f, subject: "" })); }}>Pick from list</button>}
              </span>
            ) : (
              <select required value={form.subject} onChange={(e) => (e.target.value === "__new" ? (setAdding(true), setForm((f) => ({ ...f, subject: "" }))) : setForm((f) => ({ ...f, subject: e.target.value })))}>
                <option value="" disabled>Choose a subject</option>
                {form.subject && !names.includes(form.subject) && <option value={form.subject}>{form.subject}</option>}
                {names.map((n) => <option key={n} value={n}>{n}</option>)}
                <option value="__new">+ New subject…</option>
              </select>
            )}
          </label>
          <label>Difficulty
            <select {...bind("difficulty")}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
          </label>
        </div>
        <label>Instructions<textarea rows={5} {...bind("description")} /></label>
        <button type="button" className="ghost" onClick={draft} disabled={drafting || !form.title.trim()}>
          {drafting ? "Writing…" : "Write instructions with AI"}
        </button>

        {mcq ? (
          <fieldset>
            <legend>Questions</legend>
            {questions.map((q, i) => (
              <div className="q-edit" key={i}>
                <div className="q-head">
                  <strong>Question {i + 1}</strong>
                  <label className="inline">Marks<input type="number" min="1" max="100" value={q.marks} onChange={(e) => setQ(i, { marks: e.target.value })} /></label>
                  {questions.length > 1 && <button type="button" className="ghost danger" onClick={() => setQuestions(questions.filter((_, n) => n !== i))}>Remove</button>}
                </div>
                <input required maxLength={1000} placeholder="Type the question" aria-label={`Question ${i + 1}`} value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} />
                {q.options.map((o, j) => (
                  <div className="opt-edit" key={j}>
                    <input type="radio" name={`correct-${i}`} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} aria-label={`Option ${j + 1} is correct`} />
                    <input required maxLength={300} placeholder={`Option ${j + 1}`} value={o} onChange={(e) => setOption(i, j, e.target.value)} />
                    {q.options.length > 2 && <button type="button" className="ghost" onClick={() => removeOption(i, j)} aria-label="Remove option">×</button>}
                  </div>
                ))}
                <div className="q-foot">
                  <small className="muted">Select the round button beside the correct answer.</small>
                  {q.options.length < 6 && <button type="button" className="ghost" onClick={() => setQ(i, { options: [...q.options, ""] })}>Add option</button>}
                </div>
              </div>
            ))}
            {questions.length < 100 && <button type="button" className="ghost" onClick={() => setQuestions([...questions, blankQuestion()])}>Add question</button>}
            <label className="check"><input type="checkbox" checked={form.show_answers} onChange={(e) => setForm((f) => ({ ...f, show_answers: e.target.checked }))} />Show students the correct answers after they submit</label>
          </fieldset>
        ) : (
          <fieldset>
            <legend>Marking criteria (optional)</legend>
            <p className="muted">Students see these before they start. Without criteria, students can ask AI for an estimated score after submitting.</p>
            {criteria.map((c, i) => (
              <div className="opt-edit" key={i}>
                <input required maxLength={150} placeholder="e.g. Correct explanation" aria-label="Criterion" value={c.name} onChange={(e) => setCriteria(criteria.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} />
                <input required type="number" min="1" max="1000" className="short" aria-label="Marks" value={c.marks} onChange={(e) => setCriteria(criteria.map((x, n) => (n === i ? { ...x, marks: e.target.value } : x)))} />
                <button type="button" className="ghost" onClick={() => setCriteria(criteria.filter((_, n) => n !== i))} aria-label="Remove criterion">×</button>
              </div>
            ))}
            {criteria.length < 12 && <button type="button" className="ghost" onClick={() => setCriteria([...criteria, { name: "", marks: 10 }])}>Add criterion</button>}
            {!criteria.length && <label>Total marks<input type="number" min="1" max="1000" {...bind("max_marks")} /></label>}
          </fieldset>
        )}

        <label className="check"><input type="checkbox" checked={form.ai_allowed} onChange={(e) => setForm((f) => ({ ...f, ai_allowed: e.target.checked }))} />Let students use the AI helper while they work on this assignment</label>
        <div className="row">
          <label>Minutes<input type="number" min="1" max="1440" {...bind("time_limit_minutes")} /></label>
          <label>Due<input type="datetime-local" {...bind("due_at")} /></label>
          <div className="total"><small>Total marks</small><strong>{total || 0}</strong></div>
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="primary big" disabled={saving}>Save assignment</button>
      </form>
    </Modal>
  );
}

export function Manage() {
  const { data, error, reload } = useLoad("/assignments");
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") || "");
  const [editing, setEditing] = useState(null);
  const [failure, setFailure] = useState("");
  const rows = (data || []).filter((a) => `${a.title} ${a.subject}`.toLowerCase().includes(search.toLowerCase()));

  async function remove(a) {
    if (!confirm(`Delete "${a.title}"? Its ${a.attempts} attempt(s) and marks are deleted too.`)) return;
    try { await api(`/assignments/${a.id}`, { method: "DELETE" }); reload(); } catch (e) { setFailure(e.message); }
  }

  return (
    <Page title="Assignments" intro="Create written tasks or auto-marked quizzes." error={error || failure} loading={!data}
      action={<button className="primary" onClick={() => setEditing({})}>New assignment</button>}>
      <input className="search" type="search" placeholder="Search title or subject" aria-label="Search assignments" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Assignment</th><th>Type</th><th>Due</th><th>Marks</th><th>Submitted</th><th></th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td><strong>{a.title}</strong><small>{a.subject} · {a.time_limit_minutes} min</small></td>
                <td><span className="badge">{a.type === "mcq" ? `MCQ · ${a.questions.length} Qs` : a.criteria.length ? "Written · criteria" : "Written"}</span></td>
                <td>{when(a.due_at)}</td>
                <td>{a.max_marks}</td>
                <td>
                  <progress max={Math.max(1, a.students)} value={a.submissions} />
                  <small>{a.submissions} of {a.students}</small>
                </td>
                <td className="actions">
                  <button className="ghost" onClick={() => { setFailure(""); setEditing(a); }}>Edit</button>
                  <button className="ghost" title="Make a copy to reuse" onClick={() => { setFailure(""); setEditing({ ...a, id: undefined, title: `${a.title} (copy)`, due_at: new Date(Date.now() + 7 * 864e5).toISOString() }); }}>Duplicate</button>
                  <button className="ghost danger" onClick={() => remove(a)}>Delete</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="6" className="muted">No assignments to show.</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <AssignmentForm item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </Page>
  );
}

function Review({ item, onClose, onSaved }) {
  const hasCriteria = item.criteria.length > 0;
  const mcq = item.type === "mcq";
  const [marks, setMarks] = useState(item.marks ?? "");
  const [parts, setParts] = useState(item.criteria_marks || item.criteria.map(() => ""));
  const [feedback, setFeedback] = useState(item.feedback || "");
  const [ai, setAi] = useState("");
  const [matches, setMatches] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const sum = parts.reduce((s, n) => s + Number(n || 0), 0);

  async function run(name, task) {
    setBusy(name);
    setNote("");
    try { await task(); } catch (e) { setNote(e.message); }
    setBusy("");
  }

  const copy = () => run("copy", async () => {
    await navigator.clipboard.writeText(item.answer);
    setNote("Answer copied. Open a detector and paste it.");
  });

  const save = (event) => {
    event.preventDefault();
    run("save", async () => {
      await api(`/attempts/${item.id}/grade`, { method: "PUT", body: hasCriteria ? { criteria_marks: parts.map(Number), feedback } : { marks, feedback } });
      onSaved();
    });
  };

  return (
    <Modal title={`${item.student}: ${item.title}`} onClose={onClose} wide>
      {mcq ? (
        <div>
          <p><strong>Score {item.marks}/{item.max_marks}</strong> (marked automatically)</p>
          <ol className="review-q">
            {item.questions.map((q, i) => (
              <li key={i} className={item.choices[i] === q.answer ? "right" : "wrong"}>
                <strong>{q.q}</strong>
                <small>Chose: {item.choices[i] == null ? "no answer" : q.options[item.choices[i]]}. Correct: {q.options[q.answer]}</small>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="review">
          <div>
            <h3>Answer</h3>
            <div className="answer">{item.answer || "No written answer."}</div>
            {item.answer_link && <p><a href={item.answer_link} target="_blank" rel="noreferrer">Open submitted link</a></p>}
            {item.prediction && <p className="muted">The student's AI estimate was {item.prediction.score}/{item.max_marks}.</p>}

            <h3>Similarity with classmates</h3>
            <button className="ghost" disabled={busy === "sim"} onClick={() => run("sim", async () => setMatches(await api(`/attempts/${item.id}/similarity`)))}>Check similarity</button>
            {matches && (matches.compared === 0 ? <p className="muted">No other answers to compare yet.</p> : (
              <ul className="matches">
                {matches.matches.map((m, i) => <li key={i} className={m.percent >= 40 ? "high" : ""}><span>{m.student}</span><b>{m.percent}%</b></li>)}
              </ul>
            ))}

            <h3>AI-writing detectors</h3>
            <button className="ghost" onClick={copy} disabled={!item.answer}>Copy answer</button>
            <div className="chips">
              {DETECTORS.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer">{name}</a>)}
            </div>
            <p className="muted">Detectors often get it wrong, especially for second-language writers. Treat a result as a reason to talk to the student, never as proof. Pasting sends their work to that website.</p>
          </div>

          <form onSubmit={save}>
            {hasCriteria ? (
              <>
                {item.criteria.map((c, i) => (
                  <label key={i}>{c.name} (out of {c.marks})
                    <input type="number" min="0" max={c.marks} required value={parts[i] ?? ""} onChange={(e) => setParts(parts.map((p, n) => (n === i ? e.target.value : p)))} />
                  </label>
                ))}
                <div className="total"><small>Total</small><strong>{sum}/{item.max_marks}</strong></div>
              </>
            ) : (
              <label>Marks out of {item.max_marks}<input type="number" min="0" max={item.max_marks} required value={marks} onChange={(e) => setMarks(e.target.value)} /></label>
            )}
            <label>Feedback to student<textarea rows={5} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></label>
            <button type="button" className="ghost" disabled={busy === "ai"} onClick={() => run("ai", async () => setAi((await api(`/ai/feedback/${item.id}`, { method: "POST" })).reply))}>
              {busy === "ai" ? "Reading…" : "Get AI review"}
            </button>
            {ai && (
              <div className="ai-box">
                <p>{ai}</p>
                <button type="button" className="ghost" onClick={() => setFeedback(ai)}>Use as feedback (edit before saving)</button>
              </div>
            )}
            {note && <p className="alert info" role="status">{note}</p>}
            <button className="primary" disabled={busy === "save"}>Save marks</button>
          </form>
        </div>
      )}
      {mcq && note && <p className="alert info">{note}</p>}
    </Modal>
  );
}

export function Submissions() {
  const { data, error, reload } = useLoad("/attempts");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState(null);
  const rows = (data || []).filter(
    (s) => (status === "all" || s.status === status) && `${s.student} ${s.title}`.toLowerCase().includes(search.toLowerCase())
  );
  const exportRows = () => downloadCsv("marks.csv", [
    ["Student", "Email", "Assignment", "Status", "Marks", "Out of", "Submitted"],
    ...rows.map((s) => [s.student, s.email, s.title, s.status, s.marks, s.max_marks, s.submitted_at]),
  ]);

  return (
    <Page title="Submissions" intro="Review work, give marks and feedback." error={error} loading={!data}
      action={<button className="ghost" onClick={exportRows} disabled={!rows.length}>Export CSV</button>}>
      <div className="filters">
        <input className="search" type="search" placeholder="Search student or assignment" aria-label="Search submissions" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="all">All</option><option value="submitted">Awaiting marks</option><option value="graded">Graded</option>
        </select>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Student</th><th>Assignment</th><th>Submitted</th><th>Status</th><th>Marks</th><th></th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.student}</strong><small>{s.email}</small></td>
                <td>{s.title}<small>{s.subject}</small></td>
                <td>{when(s.submitted_at)}</td>
                <td><Badge value={s.status} /></td>
                <td>{s.marks == null ? "–" : `${s.marks}/${s.max_marks}`}</td>
                <td className="actions"><button className="ghost" onClick={() => setOpen(s)}>{s.type === "mcq" ? "View" : "Review"}</button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="6" className="muted">No submissions match.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <Review item={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </Page>
  );
}

export function Pending() {
  const { data, error } = useLoad("/insights/pending");
  return (
    <Page title="Pending work" intro="Students who have not submitted yet." error={error} loading={!data}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Student</th><th>Assignment</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>
            {(data || []).map((r) => (
              <tr key={`${r.user_id}-${r.assignment_id}`}>
                <td><strong>{r.student}</strong><small>{r.email}</small></td>
                <td>{r.title}<small>{r.subject}</small></td>
                <td>{when(r.due_at)}</td>
                <td><Badge value={r.status} /></td>
              </tr>
            ))}
            {data && !data.length && <tr><td colSpan="4" className="muted">Everyone is up to date.</td></tr>}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

export function Students() {
  const { data, error } = useLoad("/insights/students");
  return (
    <Page title="Students" intro="Progress and last sign-in for every student." error={error} loading={!data}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Student</th><th>Completed</th><th>Pending</th><th>Average</th><th>Last sign-in</th></tr></thead>
          <tbody>
            {(data || []).map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong><small>{s.email}</small></td>
                <td><progress max={Math.max(1, s.total)} value={s.submitted} /><small>{s.submitted} of {s.total}</small></td>
                <td>{s.total - s.submitted}</td>
                <td>{s.average == null ? "–" : `${s.average}%`}</td>
                <td>{s.last_login ? when(s.last_login) : "Never"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

export function Gradebook() {
  const { data, error } = useLoad("/insights/gradebook");
  const cell = (s, a) => data.cells.find((c) => c.user_id === s.id && c.assignment_id === a.id);
  const text = (c, a) => (!c ? "–" : c.status === "graded" ? `${c.marks}/${a.max_marks}` : c.status === "submitted" ? "Marking" : c.status === "missed" ? "Missed" : "Working");
  const tone = (c, a) => (c?.status === "graded" ? (c.marks / a.max_marks >= 0.8 ? "hi" : c.marks / a.max_marks >= 0.5 ? "mid" : "lo") : c?.status === "missed" ? "lo" : "");

  function exportCsv() {
    downloadCsv("gradebook.csv", [["Student", ...data.assignments.map((a) => a.title)], ...data.students.map((s) => [s.name, ...data.assignments.map((a) => text(cell(s, a), a))])]);
  }

  return (
    <Page title="Gradebook" intro="Every student against every assignment." error={error} loading={!data}
      action={<button className="ghost" onClick={exportCsv} disabled={!data}><Icon name="download" size={16} /> Download CSV</button>}>
      {data && (
        <div className="table-wrap">
          <table className="grid-table">
            <thead><tr><th>Student</th>{data.assignments.map((a) => <th key={a.id}>{a.title}</th>)}</tr></thead>
            <tbody>
              {data.students.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{s.name}</th>
                  {data.assignments.map((a) => { const c = cell(s, a); return <td key={a.id} className={`gcell ${tone(c, a)}`}>{text(c, a)}</td>; })}
                </tr>
              ))}
              {!data.students.length && <tr><td colSpan={data.assignments.length + 1} className="muted">No students yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

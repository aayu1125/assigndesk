import { useState } from "react";
import { api } from "../lib";

export default function Login({ onSignIn }) {
  const [role, setRole] = useState("student");
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { ...Object.fromEntries(new FormData(event.target)), as: role };
      onSignIn(await api(`/auth/${register ? "register" : "login"}`, { method: "POST", body }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <section className="login-side">
        <div className="logo light"><img src="/logo-light.png" alt="" width="48" height="48" />AssignDesk</div>
        <div className="login-copy">
          <h1>Assignments, marks and feedback on one desk.</h1>
          <ul>
            <li>Timed work that saves itself as you type</li>
            <li>MCQs marked the moment you submit</li>
            <li>See the marking criteria before you start</li>
            <li>An AI study assistant that guides, not answers</li>
          </ul>
        </div>
        <div className="orb one" /><div className="orb two" />
      </section>
      <section className="login-form">
        <form onSubmit={submit}>
          <h2>{register ? "Create your account" : "Welcome back"}</h2>
          <div className="seg" role="tablist" aria-label="Account type">
            {[["student", "Student"], ["admin", "Teacher"], ["administrator", "Administrator"]].map(([key, label]) => (
              <button type="button" role="tab" aria-selected={role === key} key={key} className={role === key ? "on" : ""} onClick={() => { setRole(key); setError(""); if (key === "administrator") setRegister(false); }}>{label}</button>
            ))}
          </div>
          {register && <label>Full name<input name="name" required maxLength={100} autoComplete="name" /></label>}
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={register ? 8 : 1} autoComplete={register ? "new-password" : "current-password"} /></label>
          {register && role === "admin" && <label>Teacher code<input name="teacher_code" required placeholder="Given by your college" /></label>}
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="primary big" disabled={busy}>{register ? "Create account" : "Sign in"}</button>
          {role !== "administrator" && <button type="button" className="link" onClick={() => { setRegister(!register); setError(""); }}>
            {register ? "I already have an account" : `New ${role === "admin" ? "teacher" : "student"}? Create an account`}
          </button>}
        </form>
      </section>
    </div>
  );
}

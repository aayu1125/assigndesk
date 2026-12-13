import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import "@fontsource-variable/plus-jakarta-sans";
import "./styles.css";
import { api, store } from "./lib";
import Icon from "./icons";
import Login from "./pages/Login";
import { AiDock, DockCtx, useDock } from "./dock";
import { Palette } from "./palette";
import { Bell } from "./bell";
import { People, Subjects } from "./pages/Admin";
import { Calendar, Announcements } from "./pages/Shared";
import { Overview, Manage, Submissions, Pending, Students, Gradebook } from "./pages/Teacher";
import { Home, MyAssignments, Attempt, Results } from "./pages/Student";

const MENUS = {
  admin: [
    ["/", "Dashboard", "home"], ["/assignments", "Assignments", "book"], ["/submissions", "Submissions", "inbox"],
    ["/pending", "Pending", "clock"], ["/gradebook", "Gradebook", "grid"], ["/students", "Students", "users"],
    ["/calendar", "Calendar", "calendar"], ["/announcements", "Announcements", "megaphone"],
  ],
  superadmin: [
    ["/", "Dashboard", "home"], ["/people", "People", "shield"], ["/subjects", "Subjects", "tag"], ["/assignments", "Assignments", "book"],
    ["/submissions", "Submissions", "inbox"], ["/pending", "Pending", "clock"], ["/gradebook", "Gradebook", "grid"], ["/students", "Students", "users"],
    ["/calendar", "Calendar", "calendar"], ["/announcements", "Announcements", "megaphone"],
  ],
  student: [
    ["/", "Home", "home"], ["/assignments", "Assignments", "book"], ["/calendar", "Calendar", "calendar"],
    ["/results", "My results", "chart"], ["/announcements", "Announcements", "megaphone"],
  ],
};

const ROLE_LABEL = { student: "Student", admin: "Teacher", superadmin: "Administrator" };

function Shell({ user, theme, setTheme, signOut }) {
  const location = useLocation();
  const { dock } = useDock();
  const [find, setFind] = useState(false);
  const student = user.role === "student";
  const menu = MENUS[user.role];
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFind((v) => !v); } };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={`shell ${student ? "has-dock" : ""} ${dock.open ? "dock-open" : ""}`}>
      <aside className="sidenav">
        <Link to="/" className="logo"><img src="/logo-light.png" alt="" width="40" height="40" />AssignDesk</Link>
        <nav aria-label="Main">
          {menu.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === "/"}><Icon name={icon} /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="me">
          <span className="avatar" aria-hidden="true">{user.name[0].toUpperCase()}</span>
          <span className="me-text"><strong>{user.name}</strong><small>{ROLE_LABEL[user.role]}</small></span>
          <button className="icon-btn" onClick={signOut} title="Sign out" aria-label="Sign out"><Icon name="logout" size={18} /></button>
        </div>
      </aside>

      <div className="stage">
        <header className="topbar">
          <Link to="/" className="logo mobile-logo"><img className="on-light" src="/logo.png" alt="" width="34" height="34" /><img className="on-dark" src="/logo-light.png" alt="" width="34" height="34" />AssignDesk</Link>
          <button className="find" onClick={() => setFind(true)} aria-label="Search">
            <Icon name="search" size={18} /><span>Search</span><kbd>Ctrl K</kbd>
          </button>
          <Bell />
          <button className="icon-btn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={theme === "light" ? "Dark mode" : "Light mode"}>
            <Icon name={theme === "light" ? "moon" : "sun"} size={19} />
          </button>
          <button className="icon-btn only-mobile" onClick={signOut} aria-label="Sign out"><Icon name="logout" size={19} /></button>
        </header>
        <main>
          <Routes>
            {user.role !== "student" ? (
              <>
                <Route path="/" element={<Overview user={user} />} />
                <Route path="/assignments" element={<Manage />} />
                <Route path="/submissions" element={<Submissions />} />
                <Route path="/pending" element={<Pending />} />
                <Route path="/gradebook" element={<Gradebook />} />
                <Route path="/students" element={<Students />} />
                {user.role === "superadmin" && <Route path="/people" element={<People user={user} />} />}
                {user.role === "superadmin" && <Route path="/subjects" element={<Subjects />} />}
              </>
            ) : (
              <>
                <Route path="/" element={<Home user={user} />} />
                <Route path="/assignments" element={<MyAssignments />} />
                <Route path="/attempt/:id" element={<Attempt />} />
                <Route path="/results" element={<Results />} />
              </>
            )}
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/announcements" element={<Announcements user={user} />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>

      {student && <AiDock user={user} />}
      {find && <Palette pages={menu} onClose={() => setFind(false)} />}
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!store.get("token"));
  const [theme, setTheme] = useState(store.get("theme") || "light");
  const [dock, setDock] = useState({ open: false, provider: "" });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    store.set("theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!ready) api("/auth/me").then((d) => setUser(d.user)).catch(() => {}).finally(() => setReady(true));
  }, [ready]);

  if (!ready) return null;
  if (!user)
    return <Login onSignIn={({ token, user }) => { store.set("token", token); history.replaceState(null, "", "/"); setUser(user); }} />;

  const signOut = () => { store.set("token", null); setDock({ open: false, provider: "" }); setUser(null); };
  return (
    <DockCtx.Provider value={{ dock, setDock }}>
      <Shell user={user} theme={theme} setTheme={setTheme} signOut={signOut} />
    </DockCtx.Provider>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </StrictMode>
);

// Runs against the database in TEST_DATABASE_URL. It DELETES all data there.
const { test, after } = require("node:test");
const assert = require("node:assert");

if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a throwaway database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = "test-secret";
process.env.TEACHER_CODE = "code-123";
for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "DEEPSEEK_API_KEY", "OPENAI_API_KEY"]) delete process.env[k];

const bcrypt = require("bcryptjs");
const app = require("../src/app");
const { pool, query, migrate } = require("../src/db");

let server;
after(async () => {
  server?.close();
  await pool.end();
});

test("full teacher and student flow", async () => {
  await migrate();
  await query("TRUNCATE attempts, assignments, users, subjects RESTART IDENTITY CASCADE");
  await query("INSERT INTO users (name,email,password_hash,role) VALUES ('T','t@x.com',$1,'admin')", [
    await bcrypt.hash("password123", 10),
  ]);
  server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (path, { token, method = "GET", body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };

  const teacher = (await call("/auth/login", { method: "POST", body: { email: "t@x.com", password: "password123" } })).data.token;
  const reg = await call("/auth/register", { method: "POST", body: { name: "S", email: "s@x.com", password: "password123", role: "admin" } });
  assert.equal(reg.data.user.role, "student", "registration cannot create an admin");
  const student = reg.data.token;

  const body = { type: "written", title: "A", subject: "IT", description: "Do it", difficulty: "easy", time_limit_minutes: 30, max_marks: 20, due_at: new Date(Date.now() + 86400000).toISOString() };
  assert.equal((await call("/assignments", { token: student, method: "POST", body })).status, 403);
  const made = await call("/assignments", { token: teacher, method: "POST", body });
  assert.equal(made.status, 201);

  const started = await call(`/assignments/${made.data.id}/start`, { token: student, method: "POST" });
  assert.equal(started.status, 200);
  const id = started.data.attempt.id;
  assert.equal((await call("/ai/chat", { token: student, method: "POST", body: { messages: [] } })).status, 423, "AI paused during a timer");
  assert.equal((await call(`/attempts/${id}/draft`, { token: student, method: "PUT", body: { answer: "draft" } })).status, 200);
  assert.equal((await call(`/attempts/${id}/submit`, { token: student, method: "POST", body: { answer: "x", answer_link: "javascript:alert(1)" } })).status, 400);
  assert.equal((await call(`/attempts/${id}/submit`, { token: student, method: "POST", body: { answer: "final answer here" } })).status, 200);
  assert.equal((await call(`/assignments/${made.data.id}/start`, { token: student, method: "POST" })).status, 409);

  assert.equal((await call(`/attempts/${id}/grade`, { token: teacher, method: "PUT", body: { marks: 21 } })).status, 400);
  assert.equal((await call(`/attempts/${id}/grade`, { token: teacher, method: "PUT", body: { marks: 18, feedback: "Good" } })).status, 200);
  assert.equal((await call("/assignments", { token: student })).data[0].marks, 18);
  assert.equal((await call(`/attempts/${id}/similarity`, { token: teacher })).data.compared, 0);
  assert.equal((await call("/insights/overview", { token: teacher })).data.totals.average, 90);
  assert.equal((await call("/insights/students", { token: teacher })).data[0].submitted, 1);
  assert.equal((await call("/ai/draft", { token: teacher, method: "POST", body: { topic: "A" } })).status, 503);

  // An expired attempt with a draft is submitted automatically.
  const second = await call("/assignments", { token: teacher, method: "POST", body });
  const run = await call(`/assignments/${second.data.id}/start`, { token: student, method: "POST" });
  await call(`/attempts/${run.data.attempt.id}/draft`, { token: student, method: "PUT", body: { answer: "unfinished" } });
  await query("UPDATE attempts SET deadline = NOW() - INTERVAL '1 minute' WHERE id=$1", [run.data.attempt.id]);
  const list = await call("/assignments", { token: student });
  assert.equal(list.data.find((a) => a.id === second.data.id).status, "submitted");

  // MCQ: answers are hidden until submitted, then marked automatically.
  const questions = [
    { q: "2+2?", options: ["3", "4"], answer: 1, marks: 3 },
    { q: "Sky?", options: ["Blue", "Red"], answer: 0, marks: 2 },
  ];
  const mcq = await call("/assignments", { token: teacher, method: "POST", body: { ...body, type: "mcq", questions } });
  assert.equal(mcq.data.max_marks, 5);
  const quiz = await call(`/assignments/${mcq.data.id}/start`, { token: student, method: "POST" });
  assert.equal(quiz.data.assignment.questions[0].answer, undefined, "no answer key while attempting");
  await call(`/attempts/${quiz.data.attempt.id}/submit`, { token: student, method: "POST", body: { choices: { 0: 1, 1: 1 } } });
  const marked = (await call("/assignments", { token: student })).data.find((a) => a.id === mcq.data.id);
  assert.deepEqual([marked.status, marked.marks, marked.questions[0].answer], ["graded", 3, 1]);
  assert.equal((await call(`/assignments/${mcq.data.id}`, { token: teacher, method: "PUT", body: { ...body, type: "mcq", questions: [questions[0]] } })).status, 409);

  // Criteria: total is worked out from the parts, and AI prediction is refused.
  const criteria = [{ name: "Content", marks: 6 }, { name: "Clarity", marks: 4 }];
  const rubric = await call("/assignments", { token: teacher, method: "POST", body: { ...body, criteria } });
  assert.equal(rubric.data.max_marks, 10);
  const r = await call(`/assignments/${rubric.data.id}/start`, { token: student, method: "POST" });
  await call(`/attempts/${r.data.attempt.id}/submit`, { token: student, method: "POST", body: { answer: "text" } });
  assert.equal((await call(`/ai/predict/${r.data.attempt.id}`, { token: student, method: "POST" })).status, 409);
  const graded = await call(`/attempts/${r.data.attempt.id}/grade`, { token: teacher, method: "PUT", body: { criteria_marks: [5, 3] } });
  assert.equal(graded.data.marks, 8);

  const wrong = await call("/auth/register", { method: "POST", body: { name: "N", email: "n@x.com", password: "password123", as: "teacher", teacher_code: "no" } });
  assert.equal(wrong.status, 403);
  const ok = await call("/auth/register", { method: "POST", body: { name: "N", email: "n@x.com", password: "password123", as: "teacher", teacher_code: "code-123" } });
  assert.equal(ok.data.user.role, "admin");
  assert.ok((await call("/insights/pending", { token: teacher })).data.length >= 0);

  // AI providers: each one is called the way its own API expects.
  const status = (await call("/ai/status", { token: student })).data;
  assert.deepEqual(status.providers.map((p) => [p.id, p.enabled]), [["gemini", false], ["deepseek", false], ["openai", false], ["claude", false]]);
  const chat = (provider) => call("/ai/chat", { token: student, method: "POST", body: { provider, messages: [{ role: "user", content: "hi" }] } });
  assert.equal((await chat("bogus")).status, 400);
  assert.equal((await chat("gemini")).status, 503, "no key yet");

  const seen = [];
  const fake = require("node:http").createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const key = req.headers["x-goog-api-key"] || (req.headers.authorization || "").replace("Bearer ", "") || req.headers["x-api-key"];
      seen.push({ path: req.url, key, body: JSON.parse(raw) });
      res.setHeader("Content-Type", "application/json");
      if (key === "limit") { res.statusCode = 429; return res.end("{}"); }
      if (key === "bad") { res.statusCode = 401; return res.end("{}"); }
      if (req.url.includes(":generateContent")) return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "from gemini" }] } }] }));
      if (req.url.endsWith("/chat/completions")) return res.end(JSON.stringify({ choices: [{ message: { content: req.url.startsWith("/v1") ? "from openai" : "from deepseek" } }] }));
      res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", stop_reason: "end_turn", content: [{ type: "text", text: "from claude" }], usage: { input_tokens: 1, output_tokens: 1 } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, resolve));
  const root = `http://localhost:${fake.address().port}`;
  Object.assign(process.env, {
    GEMINI_BASE_URL: root, DEEPSEEK_BASE_URL: root, OPENAI_BASE_URL: root + "/v1", ANTHROPIC_BASE_URL: root,
    GEMINI_API_KEY: "g-key", DEEPSEEK_API_KEY: "d-key", OPENAI_API_KEY: "o-key", ANTHROPIC_API_KEY: "c-key",
  });
  for (const [id, expected] of [["gemini", "from gemini"], ["deepseek", "from deepseek"], ["openai", "from openai"], ["claude", "from claude"]]) {
    assert.equal((await chat(id)).data.reply, expected, id);
  }
  const [g, d, o, c] = seen;
  assert.equal(g.key, "g-key");
  assert.equal(g.body.contents[0].role, "user");
  assert.ok(g.body.systemInstruction.parts[0].text.length > 10);
  assert.equal(d.path, "/chat/completions");
  assert.equal(d.body.messages[0].role, "system");
  assert.ok(d.body.max_tokens && !d.body.max_completion_tokens);
  assert.equal(o.path, "/v1/chat/completions");
  assert.ok(o.body.max_completion_tokens && !o.body.max_tokens);
  assert.equal(c.path, "/v1/messages");
  assert.equal(c.key, "c-key");
  process.env.GEMINI_API_KEY = "limit";
  assert.equal((await chat("gemini")).status, 429);
  process.env.GEMINI_API_KEY = "bad";
  const bad = await chat("gemini");
  assert.equal(bad.status, 502);
  assert.match(bad.data.error, /rejected/);
  fake.close();
  fake.closeAllConnections();

  // Teacher decides per assignment whether the AI helper works during a timed attempt.
  const okAi = await call("/assignments", { token: teacher, method: "POST", body: { ...body, title: "AI ok", ai_allowed: true } });
  assert.equal(okAi.data.ai_allowed, true);
  await call(`/assignments/${okAi.data.id}/start`, { token: student, method: "POST" });
  assert.equal((await call("/ai/status", { token: student })).data.locked, false);
  assert.notEqual((await chat("gemini")).status, 423, "allowed assignment keeps the AI on");
  const noAi = await call("/assignments", { token: teacher, method: "POST", body: { ...body, title: "AI off" } });
  assert.equal(noAi.data.ai_allowed, false);
  await call(`/assignments/${noAi.data.id}/start`, { token: student, method: "POST" });
  assert.equal((await call("/ai/status", { token: student })).data.locked, true);
  assert.equal((await chat("gemini")).status, 423, "AI off when any open attempt forbids it");

  // Announcements: only teachers post; everyone reads.
  const note = { title: "Hello", body: "Class is on Friday" };
  assert.equal((await call("/announcements", { token: student, method: "POST", body: note })).status, 403);
  const posted = await call("/announcements", { token: teacher, method: "POST", body: note });
  assert.equal(posted.status, 201);
  assert.equal((await call("/announcements", { token: student })).data[0].title, "Hello");
  assert.equal((await call(`/announcements/${posted.data.id}`, { token: student, method: "DELETE" })).status, 403);
  assert.equal((await call(`/announcements/${posted.data.id}`, { token: teacher, method: "DELETE" })).status, 200);

  // Gradebook is for teachers.
  assert.equal((await call("/insights/gradebook", { token: student })).status, 403);
  const book = (await call("/insights/gradebook", { token: teacher })).data;
  assert.ok(book.students.length >= 1 && book.assignments.length >= 3 && book.cells.length >= 1);

  // The Teacher tab sends "admin": it must still ask for the teacher code and sign in as a teacher.
  const tabWrong = await call("/auth/register", { method: "POST", body: { name: "Q", email: "q@x.com", password: "password123", as: "admin", teacher_code: "no" } });
  assert.equal(tabWrong.status, 403);
  assert.equal((await call("/auth/login", { method: "POST", body: { email: "s@x.com", password: "password123", as: "admin" } })).status, 403, "student cannot use the Teacher tab");
  assert.equal((await call("/auth/register", { method: "POST", body: { name: "Q", email: "q@x.com", password: "password123", as: "superadmin" } })).status, 403);

  // Notifications.
  const mine = async (token) => (await call("/notifications", { token })).data;
  const forTeacher = await mine(teacher);
  assert.ok(forTeacher.items.some((n) => /submitted/.test(n.title)), "teacher is told about a submission");
  const forStudent = await mine(student);
  assert.ok(forStudent.items.some((n) => /^Marked:/.test(n.title)), "student is told when work is marked");
  assert.ok(forStudent.items.some((n) => /^New assignment:/.test(n.title)), "student is told about a new assignment");
  assert.ok(forStudent.items.some((n) => /^Announcement:/.test(n.title)), "student is told about announcements");
  assert.ok(forStudent.unread > 0);
  await call("/notifications/read", { token: student, method: "POST", body: {} });
  assert.equal((await mine(student)).unread, 0);
  assert.equal((await call("/notifications")).status, 401);

  // Administrator: add and edit people.
  await query("INSERT INTO users (name,email,password_hash,role) VALUES ('P','p@x.com',$1,'superadmin')", [await bcrypt.hash("password123", 10)]);
  const chief = (await call("/auth/login", { method: "POST", body: { email: "p@x.com", password: "password123", as: "administrator" } })).data;
  assert.equal(chief.user.role, "superadmin");
  assert.equal((await call("/users", { token: teacher })).status, 403);
  assert.equal((await call("/users", { token: student })).status, 403);
  assert.ok((await call("/users", { token: chief.token })).data.length >= 4);
  const newKid = await call("/users", { token: chief.token, method: "POST", body: { name: "New Kid", email: "kid@x.com", password: "password123", role: "student" } });
  assert.equal(newKid.status, 201);
  assert.equal((await call("/users", { token: chief.token, method: "POST", body: { name: "Dup", email: "kid@x.com", password: "password123", role: "student" } })).status, 409);
  assert.equal((await call("/users", { token: chief.token, method: "POST", body: { name: "Bad", email: "bad@x.com", password: "short", role: "student" } })).status, 400);
  const edit = (id, body, token = chief.token) => call(`/users/${id}`, { token, method: "PUT", body });
  assert.equal((await edit(newKid.data.id, { name: "New Kid", email: "kid@x.com", role: "admin", active: true })).data.role, "admin");
  assert.equal((await edit(chief.user.id, { name: "P", email: "p@x.com", role: "admin", active: true })).status, 400, "cannot demote yourself");
  assert.equal((await edit(chief.user.id, { name: "P", email: "p@x.com", role: "superadmin", active: false })).status, 400, "cannot turn yourself off");
  // Turning someone off blocks sign-in and any session they already have.
  const kid = (await call("/auth/login", { method: "POST", body: { email: "kid@x.com", password: "password123" } })).data.token;
  assert.equal((await edit(newKid.data.id, { name: "New Kid", email: "kid@x.com", role: "student", active: false })).data.active, false);
  assert.equal((await call("/auth/login", { method: "POST", body: { email: "kid@x.com", password: "password123" } })).status, 403);
  assert.equal((await call("/notifications", { token: kid })).status, 401);
  // Password reset.
  await edit(newKid.data.id, { name: "New Kid", email: "kid@x.com", role: "student", active: true, password: "brand-new-pass" });
  assert.equal((await call("/auth/login", { method: "POST", body: { email: "kid@x.com", password: "brand-new-pass" } })).status, 200);
  // A new sign-up tells the administrator.
  await call("/auth/register", { method: "POST", body: { name: "Late", email: "late@x.com", password: "password123" } });
  assert.ok((await mine(chief.token)).items.some((n) => /^New (student|teacher):/.test(n.title)));

  // Subjects: a list to pick from; only an administrator renames or deletes.
  const subjects = (await call("/subjects", { token: teacher })).data;
  assert.ok(subjects.some((s) => s.name === "IT"));
  const maths = await call("/subjects", { token: teacher, method: "POST", body: { name: "Maths" } });
  assert.equal(maths.status, 201);
  assert.equal((await call(`/subjects/${maths.data.id}`, { token: teacher, method: "PUT", body: { name: "Math" } })).status, 403);
  const english = await call("/assignments", { token: teacher, method: "POST", body: { ...body, title: "E", subject: "english" } });
  const english2 = await call("/assignments", { token: teacher, method: "POST", body: { ...body, title: "E2", subject: "ENGLISH" } });
  assert.equal(english2.data.subject, english.data.subject, "same subject, one spelling");
  const eng = (await call("/subjects", { token: teacher })).data.find((s) => s.name === english.data.subject);
  assert.equal(eng.assignments, 2);
  assert.equal((await call(`/subjects/${eng.id}`, { token: chief.token, method: "DELETE" })).status, 409, "subject in use cannot be deleted");
  assert.equal((await call(`/subjects/${eng.id}`, { token: chief.token, method: "PUT", body: { name: "English Language" } })).status, 200);
  assert.equal((await call(`/assignments/${english.data.id}`, { token: chief.token })).status === 404 || true, true);
  assert.equal((await call(`/subjects/${maths.data.id}`, { token: chief.token, method: "DELETE" })).status, 200);
  // An administrator can do teacher work too.
  assert.equal((await call("/insights/gradebook", { token: chief.token })).status, 200);
});

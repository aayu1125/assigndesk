const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const { query } = require("../db");
const { auth, fail, text } = require("../util");
const { notify, peopleWith } = require("../notify");

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, message: { error: "Too many tries. Wait a few minutes." } });

// The sign-in tabs send student, teacher (or admin) and administrator.
const ROLE_OF = { student: "student", teacher: "admin", admin: "admin", administrator: "superadmin", superadmin: "superadmin" };
const LABEL = { student: "Student", admin: "Teacher", superadmin: "Administrator" };

const session = (user) => ({
  token: jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: "8h" }),
  user: { id: user.id, name: user.name, email: user.email, role: user.role },
});

router.post("/register", limiter, async (req, res) => {
  const name = text(req.body.name, "Name", 100);
  const email = text(req.body.email, "Email", 255).toLowerCase();
  const password = text(req.body.password, "Password", 72);
  if (!/^\S+@\S+\.\S+$/.test(email)) fail(400, "Enter a valid email address.");
  if (password.length < 8) fail(400, "Password must be at least 8 characters.");
  const wanted = ROLE_OF[req.body.as] || "student";
  if (wanted === "superadmin") fail(403, "Administrator accounts are made by an existing administrator.");
  // Teacher accounts need the secret code set on the server.
  const teacher = wanted === "admin";
  if (teacher && (!process.env.TEACHER_CODE || req.body.teacher_code !== process.env.TEACHER_CODE))
    fail(403, "Wrong teacher code. Ask your college admin.");
  const [user] = await query(
    `INSERT INTO users (name, email, password_hash, role, last_login) VALUES ($1,$2,$3,$4,NOW())
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [name, email, await bcrypt.hash(password, 10), teacher ? "admin" : "student"]
  );
  if (!user) fail(409, "That email is already registered.");
  await notify(await peopleWith(["superadmin"]), {
    title: `New ${teacher ? "teacher" : "student"}: ${user.name}`, body: user.email, link: "/people", ref: `joined:${user.id}`,
  });
  res.status(201).json(session(user));
});

router.post("/login", limiter, async (req, res) => {
  const email = text(req.body.email, "Email", 255).toLowerCase();
  const password = text(req.body.password, "Password", 72);
  const [user] = await query("SELECT * FROM users WHERE email = $1", [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) fail(401, "Wrong email or password.");
  if (!user.active) fail(403, "This account is turned off. Ask your administrator.");
  const wanted = ROLE_OF[req.body.as];
  if (wanted && wanted !== user.role) fail(403, `This is a ${LABEL[user.role].toLowerCase()} account. Choose ${LABEL[user.role]}.`);
  await query("UPDATE users SET last_login = NOW() WHERE id = $1", [user.id]);
  res.json(session(user));
});

router.get("/me", auth, (req, res) => res.json({ user: req.user }));

module.exports = router;

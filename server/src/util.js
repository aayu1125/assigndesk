const jwt = require("jsonwebtoken");
const { query } = require("./db");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => {
  throw new HttpError(status, message);
};

async function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    fail(401, "Please sign in again.");
  }
  const [user] = await query("SELECT id, name, email, role, active FROM users WHERE id = $1", [payload.id]);
  if (!user) fail(401, "Please sign in again.");
  if (!user.active) fail(401, "This account is turned off. Ask your administrator.");
  req.user = user;
  next();
}

// only("admin") means teacher, and an administrator can do everything a teacher can.
const only = (role) => (req, res, next) => {
  const mine = req.user.role;
  const allowed = role === "admin" ? mine === "admin" || mine === "superadmin" : mine === role;
  if (!allowed) fail(403, "You do not have access to this.");
  next();
};

const text = (value, label, max = 5000) => {
  if (typeof value !== "string" || !value.trim()) fail(400, `${label} is required.`);
  if (value.length > max) fail(400, `${label} is too long.`);
  return value.trim();
};

const int = (value, label, min, max) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} must be between ${min} and ${max}.`);
  return n;
};

// Only http(s) links are stored, so a "javascript:" link can never reach the teacher's screen.
const link = (value) => {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    /* handled below */
  }
  return fail(400, "The answer link must start with http:// or https://");
};

module.exports = { HttpError, fail, auth, only, text, int, link };

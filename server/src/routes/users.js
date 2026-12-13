const router = require("express").Router();
const bcrypt = require("bcryptjs");
const { query } = require("../db");
const { auth, only, fail, text, int } = require("../util");

// Administrator only: add and edit every account.
router.use(auth, only("superadmin"));

const ROLES = ["student", "admin", "superadmin"];
const COLUMNS = "id, name, email, role, active, last_login, created_at";

function readRole(value) {
  if (!ROLES.includes(value)) fail(400, "Choose Student, Teacher or Administrator.");
  return value;
}
function readEmail(value) {
  const email = text(value, "Email", 255).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) fail(400, "Enter a valid email address.");
  return email;
}
function readPassword(value) {
  const password = text(value, "Password", 72);
  if (password.length < 8) fail(400, "Password must be at least 8 characters.");
  return password;
}

router.get("/", async (req, res) => {
  res.json(await query(`SELECT ${COLUMNS} FROM users ORDER BY role DESC, name LIMIT 1000`));
});

router.post("/", async (req, res) => {
  const [row] = await query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4)
     ON CONFLICT (email) DO NOTHING RETURNING ${COLUMNS}`,
    [text(req.body.name, "Name", 100), readEmail(req.body.email), await bcrypt.hash(readPassword(req.body.password), 10), readRole(req.body.role)]
  );
  if (!row) fail(409, "That email is already registered.");
  res.status(201).json(row);
});

router.put("/:id", async (req, res) => {
  const id = int(req.params.id, "Person", 1, 2147483647);
  const [old] = await query("SELECT id, role, active FROM users WHERE id = $1", [id]);
  if (!old) fail(404, "Person not found.");
  const role = readRole(req.body.role);
  const active = req.body.active !== false;
  if (id === req.user.id && (role !== old.role || !active)) fail(400, "You cannot change your own role or turn yourself off.");
  if (old.role === "superadmin" && (role !== "superadmin" || !active)) {
    const [{ others }] = await query("SELECT COUNT(*)::int AS others FROM users WHERE role='superadmin' AND active AND id <> $1", [id]);
    if (!others) fail(400, "There must be at least one active administrator.");
  }
  const sets = ["name=$1", "email=$2", "role=$3", "active=$4"];
  const values = [text(req.body.name, "Name", 100), readEmail(req.body.email), role, active];
  if (req.body.password) { values.push(await bcrypt.hash(readPassword(req.body.password), 10)); sets.push(`password_hash=$${values.length}`); }
  values.push(id);
  try {
    const [row] = await query(`UPDATE users SET ${sets.join(", ")} WHERE id=$${values.length} RETURNING ${COLUMNS}`, values);
    res.json(row);
  } catch (error) {
    if (error.code === "23505") fail(409, "That email is already used by someone else.");
    throw error;
  }
});

module.exports = router;

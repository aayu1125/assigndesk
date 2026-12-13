const router = require("express").Router();
const { query } = require("../db");
const { auth, only, fail, text, int } = require("../util");

router.use(auth);

router.get("/", async (req, res) => {
  res.json(
    await query(
      `SELECT s.id, s.name, COUNT(a.id)::int AS assignments
       FROM subjects s LEFT JOIN assignments a ON lower(a.subject) = lower(s.name)
       GROUP BY s.id ORDER BY s.name`
    )
  );
});

router.post("/", only("admin"), async (req, res) => {
  const name = text(req.body.name, "Subject", 80);
  await query("INSERT INTO subjects (name) VALUES ($1) ON CONFLICT DO NOTHING", [name]);
  const [row] = await query("SELECT id, name FROM subjects WHERE lower(name) = lower($1)", [name]);
  res.status(201).json(row);
});

router.put("/:id", only("superadmin"), async (req, res) => {
  const id = int(req.params.id, "Subject", 1, 2147483647);
  const name = text(req.body.name, "Subject", 80);
  const [old] = await query("SELECT name FROM subjects WHERE id = $1", [id]);
  if (!old) fail(404, "Subject not found.");
  const [clash] = await query("SELECT id FROM subjects WHERE lower(name) = lower($1) AND id <> $2", [name, id]);
  if (clash) fail(409, "A subject with that name already exists.");
  await query("UPDATE subjects SET name = $1 WHERE id = $2", [name, id]);
  await query("UPDATE assignments SET subject = $1 WHERE lower(subject) = lower($2)", [name, old.name]);
  res.json({ id, name });
});

router.delete("/:id", only("superadmin"), async (req, res) => {
  const id = int(req.params.id, "Subject", 1, 2147483647);
  const [row] = await query(
    "SELECT s.id, (SELECT COUNT(*)::int FROM assignments a WHERE lower(a.subject) = lower(s.name)) AS used FROM subjects s WHERE s.id = $1",
    [id]
  );
  if (!row) fail(404, "Subject not found.");
  if (row.used) fail(409, `${row.used} assignment(s) use this subject. Rename it instead.`);
  await query("DELETE FROM subjects WHERE id = $1", [id]);
  res.json({ id });
});

module.exports = router;

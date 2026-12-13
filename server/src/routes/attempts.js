const router = require("express").Router();
const { query, closeExpired, markMcq } = require("../db");
const { auth, only, fail, int, link } = require("../util");
const { notify } = require("../notify");
const { similarity } = require("../similarity");

router.use(auth);

const answerText = (value) => {
  if (typeof value !== "string") return "";
  if (value.length > 20000) fail(400, "The answer is too long (20,000 characters maximum).");
  return value;
};

// Keeps only valid {questionIndex: optionIndex} pairs.
const choiceMap = (value) => {
  const out = {};
  for (const [k, v] of Object.entries(value || {}).slice(0, 100)) {
    if (/^\d{1,3}$/.test(k) && Number.isInteger(v) && v >= 0 && v < 6) out[k] = v;
  }
  return out;
};

// Save a draft, or submit it. Both only work while the timer is running.
async function write(req, res, submit) {
  await closeExpired();
  const id = int(req.params.id, "Attempt", 1, 2147483647);
  const answer = answerText(req.body.answer);
  const choices = choiceMap(req.body.choices);
  const url = submit ? link(req.body.answer_link) : String(req.body.answer_link || "").slice(0, 2000);
  // Drafts keep only links that are already safe to show.
  const safeUrl = submit || /^https?:\/\//i.test(url) ? url : "";
  const [open] = await query("SELECT deadline FROM attempts WHERE id=$1 AND user_id=$2 AND status='in_progress'", [id, req.user.id]);
  if (!open) fail(409, "This attempt is closed.");
  const timeUp = open.deadline - Date.now() < 2000;
  if (submit && !timeUp && !answer.trim() && !safeUrl && !Object.keys(choices).length)
    fail(400, "Answer something before submitting.");
  const [row] = await query(
    `UPDATE attempts SET answer=$1, answer_link=$2, choices=$3
       ${submit ? ", status='submitted', submitted_at=NOW()" : ""}
     WHERE id=$4 AND status='in_progress' RETURNING *`,
    [answer, safeUrl, JSON.stringify(choices), id]
  );
  if (!row) fail(409, "This attempt is closed.");
  if (submit) {
    await markMcq();
    const [info] = await query(
      `SELECT a.title, a.created_by, u.name FROM assignments a, users u WHERE a.id = $1 AND u.id = $2`,
      [row.assignment_id, req.user.id]
    );
    if (info?.created_by) await notify([info.created_by], { title: `${info.name} submitted ${info.title}`, body: "Open Submissions to read and mark it.", link: "/submissions", ref: `sub:${row.id}` });
  }
  res.json(row);
}

router.put("/:id/draft", only("student"), (req, res) => write(req, res, false));
router.post("/:id/submit", only("student"), (req, res) => write(req, res, true));

router.get("/", only("admin"), async (req, res) => {
  await closeExpired();
  res.json(
    await query(`
      SELECT t.id, t.assignment_id, t.status, t.marks, t.feedback, t.answer, t.answer_link, t.submitted_at, t.choices, t.criteria_marks, t.prediction,
        a.title, a.subject, a.max_marks, a.type, a.criteria, a.questions, u.name AS student, u.email
      FROM attempts t JOIN assignments a ON a.id = t.assignment_id JOIN users u ON u.id = t.user_id
      WHERE t.status IN ('submitted','graded') ORDER BY t.submitted_at DESC`)
  );
});

router.put("/:id/grade", only("admin"), async (req, res) => {
  const id = int(req.params.id, "Submission", 1, 2147483647);
  const [found] = await query(
    `SELECT a.max_marks, a.criteria, a.type, a.title FROM attempts t JOIN assignments a ON a.id = t.assignment_id
     WHERE t.id = $1 AND t.status IN ('submitted','graded')`,
    [id]
  );
  if (!found) fail(404, "Submission not found.");
  if (found.type === "mcq") fail(409, "MCQs are marked automatically.");
  // With marking criteria, the total is the sum of the marks given for each criterion.
  let parts = null;
  let marks;
  if (found.criteria.length) {
    const given = Array.isArray(req.body.criteria_marks) ? req.body.criteria_marks : [];
    parts = found.criteria.map((c, i) => int(given[i] ?? "x", c.name, 0, c.marks));
    marks = parts.reduce((sum, n) => sum + n, 0);
  } else {
    marks = int(req.body.marks, "Marks", 0, found.max_marks);
  }
  const [row] = await query(
    "UPDATE attempts SET marks=$1, feedback=$2, criteria_marks=$3, status='graded' WHERE id=$4 RETURNING *",
    [marks, String(req.body.feedback || "").slice(0, 4000), parts && JSON.stringify(parts), id]
  );
  await notify([row.user_id], { title: `Marked: ${found.title}`, body: `You got ${marks} out of ${found.max_marks}.`, link: "/results", ref: `graded:${id}:${marks}` });
  res.json(row);
});

router.get("/:id/similarity", only("admin"), async (req, res) => {
  const id = int(req.params.id, "Submission", 1, 2147483647);
  const [mine] = await query("SELECT assignment_id, answer FROM attempts WHERE id = $1", [id]);
  if (!mine) fail(404, "Submission not found.");
  const others = await query(
    `SELECT u.name AS student, t.answer FROM attempts t JOIN users u ON u.id = t.user_id
     WHERE t.assignment_id = $1 AND t.id <> $2 AND t.status IN ('submitted','graded')`,
    [mine.assignment_id, id]
  );
  const matches = others
    .map((o) => ({ student: o.student, percent: similarity(mine.answer, o.answer) }))
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 5);
  res.json({ compared: others.length, matches });
});

module.exports = router;

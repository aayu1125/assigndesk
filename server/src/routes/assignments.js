const router = require("express").Router();
const { query, closeExpired } = require("../db");
const { auth, only, fail, text, int } = require("../util");
const { notify, peopleWith } = require("../notify");

router.use(auth);

const list = (value, label, max) => {
  if (!Array.isArray(value) || value.length > max) fail(400, `${label}: at most ${max} allowed.`);
  return value;
};

function readBody(body) {
  const due = new Date(body.due_at);
  if (Number.isNaN(due.getTime())) fail(400, "Choose a due date.");
  if (!["easy", "medium", "hard"].includes(body.difficulty)) fail(400, "Choose a difficulty.");
  if (!["written", "mcq"].includes(body.type)) fail(400, "Choose written or MCQ.");

  let criteria = [];
  let questions = [];
  let maxMarks;
  if (body.type === "mcq") {
    questions = list(body.questions, "Questions", 100).map((q, i) => {
      const options = list(q?.options, "Options", 6).map((o) => text(o, `Question ${i + 1} option`, 300));
      if (options.length < 2) fail(400, `Question ${i + 1} needs at least two options.`);
      return {
        q: text(q.q, `Question ${i + 1}`, 1000),
        options,
        answer: int(q.answer, `Question ${i + 1} correct answer`, 0, options.length - 1),
        marks: int(q.marks, `Question ${i + 1} marks`, 1, 100),
      };
    });
    if (!questions.length) fail(400, "Add at least one question.");
    maxMarks = questions.reduce((s, q) => s + q.marks, 0);
  } else {
    criteria = list(body.criteria || [], "Criteria", 12).map((c) => ({
      name: text(c?.name, "Criterion name", 150),
      marks: int(c.marks, "Criterion marks", 1, 1000),
    }));
    maxMarks = criteria.length ? criteria.reduce((s, c) => s + c.marks, 0) : body.max_marks;
  }

  return [
    text(body.title, "Title", 200),
    text(body.subject, "Subject", 80),
    text(body.description, "Instructions"),
    body.difficulty,
    int(body.time_limit_minutes, "Time limit", 1, 1440),
    int(maxMarks, "Total marks", 1, 1000),
    due,
    body.type,
    JSON.stringify(criteria),
    JSON.stringify(questions),
    body.show_answers !== false,
    body.ai_allowed === true,
  ];
}

const hideAnswers = (questions) => questions.map(({ answer, ...rest }) => rest);

// A student never receives correct answers before submitting (or at all, if the teacher turned that off).
function forStudent(row) {
  const done = row.status === "submitted" || row.status === "graded";
  if (!(done && row.show_answers)) row.questions = hideAnswers(row.questions);
  return row;
}

router.get("/", async (req, res) => {
  await closeExpired();
  if (req.user.role === "admin") {
    return res.json(
      await query(`
        SELECT a.*, COUNT(t.id)::int AS attempts,
          COUNT(t.id) FILTER (WHERE t.status IN ('submitted','graded'))::int AS submissions,
          (SELECT COUNT(*) FROM users WHERE role = 'student')::int AS students
        FROM assignments a LEFT JOIN attempts t ON t.assignment_id = a.id
        GROUP BY a.id ORDER BY a.due_at`)
    );
  }
  const rows = await query(
    `SELECT a.*, t.id AS attempt_id, t.marks, t.feedback, t.answer, t.answer_link, t.submitted_at,
       t.deadline, t.choices, t.criteria_marks, t.prediction,
       CASE WHEN t.status IS NOT NULL THEN t.status
            WHEN a.due_at < NOW() THEN 'missed' ELSE 'pending' END AS status
     FROM assignments a LEFT JOIN attempts t ON t.assignment_id = a.id AND t.user_id = $1
     ORDER BY a.due_at`,
    [req.user.id]
  );
  // Questions stay hidden until the student starts the timer.
  res.json(rows.map((r) => {
    const row = forStudent(r);
    row.question_count = row.questions.length;
    if (row.status === "pending" || row.status === "missed") row.questions = [];
    return row;
  }));
});

// Keep one spelling of each subject, so "english" and "English" never become two.
async function canonicalSubject(name) {
  await query("INSERT INTO subjects (name) VALUES ($1) ON CONFLICT DO NOTHING", [name]);
  const [row] = await query("SELECT name FROM subjects WHERE lower(name) = lower($1)", [name]);
  return row.name;
}

router.post("/", only("admin"), async (req, res) => {
  const values = readBody(req.body);
  values[1] = await canonicalSubject(values[1]);
  const [row] = await query(
    `INSERT INTO assignments (title, subject, description, difficulty, time_limit_minutes, max_marks, due_at,
       type, criteria, questions, show_answers, ai_allowed, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [...values, req.user.id]
  );
  await notify(await peopleWith(["student"]), {
    title: `New assignment: ${row.title}`, body: `${row.subject}. Due ${new Date(row.due_at).toDateString()}.`, link: "/assignments", ref: `new:${row.id}`,
  });
  res.status(201).json(row);
});

router.put("/:id", only("admin"), async (req, res) => {
  const id = int(req.params.id, "Assignment", 1, 2147483647);
  const values = readBody(req.body);
  values[1] = await canonicalSubject(values[1]);
  const [old] = await query(
    `SELECT max_marks, type, criteria = $2::jsonb AS same_criteria, questions = $3::jsonb AS same_questions,
       EXISTS (SELECT 1 FROM attempts WHERE assignment_id = $1) AS started
     FROM assignments WHERE id = $1`,
    [id, values[8], values[9]]
  );
  if (!old) fail(404, "Assignment not found.");
  const changed = old.type !== values[7] || !old.same_criteria || !old.same_questions || old.max_marks !== values[5];
  if (old.started && changed)
    fail(409, "Students have already started this. Questions, criteria and total marks are locked.");
  const [row] = await query(
    `UPDATE assignments SET title=$1, subject=$2, description=$3, difficulty=$4, time_limit_minutes=$5,
       max_marks=$6, due_at=$7, type=$8, criteria=$9, questions=$10, show_answers=$11, ai_allowed=$12
     WHERE id=$13 RETURNING *`,
    [...values, id]
  );
  res.json(row);
});

router.delete("/:id", only("admin"), async (req, res) => {
  const [row] = await query("DELETE FROM assignments WHERE id = $1 RETURNING id", [
    int(req.params.id, "Assignment", 1, 2147483647),
  ]);
  if (!row) fail(404, "Assignment not found.");
  res.json(row);
});

// Start (or resume) the one timed attempt a student gets.
router.post("/:id/start", only("student"), async (req, res) => {
  await closeExpired();
  const id = int(req.params.id, "Assignment", 1, 2147483647);
  const [assignment] = await query("SELECT * FROM assignments WHERE id = $1", [id]);
  if (!assignment) fail(404, "Assignment not found.");
  let [attempt] = await query("SELECT * FROM attempts WHERE user_id=$1 AND assignment_id=$2", [req.user.id, id]);
  if (!attempt) {
    if (assignment.due_at < new Date()) fail(409, "The due date has passed.");
    // The timer never runs beyond the due date.
    [attempt] = await query(
      `INSERT INTO attempts (user_id, assignment_id, deadline)
       VALUES ($1, $2, LEAST(NOW() + $3 * INTERVAL '1 minute', $4::timestamptz))
       ON CONFLICT (user_id, assignment_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING *`,
      [req.user.id, id, assignment.time_limit_minutes, assignment.due_at]
    );
  }
  if (attempt.status !== "in_progress") fail(409, "This attempt is already closed.");
  const seconds_left = Math.max(0, Math.round((attempt.deadline - Date.now()) / 1000));
  const total_seconds = Math.max(1, Math.round((attempt.deadline - attempt.started_at) / 1000));
  assignment.questions = hideAnswers(assignment.questions);
  res.json({ assignment, attempt, seconds_left, total_seconds });
});

module.exports = router;

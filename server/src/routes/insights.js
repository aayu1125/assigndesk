const router = require("express").Router();
const { query, closeExpired } = require("../db");
const { auth, only } = require("../util");

router.use(auth);

router.get("/overview", only("admin"), async (req, res) => {
  await closeExpired();
  const [totals] = await query(`
    SELECT (SELECT COUNT(*) FROM assignments)::int AS assignments,
      (SELECT COUNT(*) FROM users WHERE role='student')::int AS students,
      (SELECT COUNT(*) FROM attempts WHERE status IN ('submitted','graded'))::int AS submissions,
      (SELECT COUNT(*) FROM attempts WHERE status='submitted')::int AS to_grade,
      (SELECT ROUND(AVG(t.marks * 100.0 / a.max_marks))::int FROM attempts t
         JOIN assignments a ON a.id=t.assignment_id WHERE t.status='graded') AS average`);
  const daily = await query(`
    SELECT to_char(d, 'Dy') AS label, COUNT(t.id)::int AS value
    FROM generate_series(CURRENT_DATE - 6, CURRENT_DATE, INTERVAL '1 day') d
    LEFT JOIN attempts t ON t.submitted_at::date = d::date AND t.status IN ('submitted','graded')
    GROUP BY d ORDER BY d`);
  const grades = await query(`
    WITH p AS (SELECT t.marks * 100.0 / a.max_marks AS pct FROM attempts t
               JOIN assignments a ON a.id=t.assignment_id WHERE t.status='graded')
    SELECT b.label, COUNT(p.pct)::int AS value
    FROM (VALUES (1,'Below 40',0,40),(2,'40-59',40,60),(3,'60-79',60,80),(4,'80-100',80,101)) b(i,label,lo,hi)
    LEFT JOIN p ON p.pct >= b.lo AND p.pct < b.hi
    GROUP BY b.i, b.label ORDER BY b.i`);
  const recent = await query(`
    SELECT t.id, u.name AS student, a.title, t.status, t.marks, a.max_marks, t.submitted_at
    FROM attempts t JOIN users u ON u.id=t.user_id JOIN assignments a ON a.id=t.assignment_id
    WHERE t.status IN ('submitted','graded') ORDER BY t.submitted_at DESC LIMIT 5`);
  res.json({ totals, daily, grades, recent });
});

router.get("/students", only("admin"), async (req, res) => {
  await closeExpired();
  res.json(
    await query(`
      SELECT u.id, u.name, u.email, u.last_login,
        COUNT(t.id) FILTER (WHERE t.status IN ('submitted','graded'))::int AS submitted,
        (SELECT COUNT(*) FROM assignments)::int AS total,
        ROUND(AVG(t.marks * 100.0 / a.max_marks) FILTER (WHERE t.status='graded'))::int AS average
      FROM users u LEFT JOIN attempts t ON t.user_id=u.id
      LEFT JOIN assignments a ON a.id=t.assignment_id
      WHERE u.role='student' GROUP BY u.id ORDER BY u.name`)
  );
});

// Every student against every assignment: the class gradebook.
router.get("/gradebook", only("admin"), async (req, res) => {
  await closeExpired();
  const students = await query("SELECT id, name FROM users WHERE role='student' ORDER BY name");
  const assignments = await query("SELECT id, title, max_marks FROM assignments ORDER BY due_at");
  const cells = await query("SELECT user_id, assignment_id, status, marks FROM attempts");
  res.json({ students, assignments, cells });
});

// Who has not submitted what yet.
router.get("/pending", only("admin"), async (req, res) => {
  await closeExpired();
  res.json(
    await query(`
      SELECT u.id AS user_id, a.id AS assignment_id, u.name AS student, u.email, a.title, a.subject, a.due_at,
        COALESCE(t.status, CASE WHEN a.due_at < NOW() THEN 'missed' ELSE 'pending' END) AS status
      FROM users u CROSS JOIN assignments a
      LEFT JOIN attempts t ON t.user_id=u.id AND t.assignment_id=a.id
      WHERE u.role='student' AND (t.id IS NULL OR t.status IN ('in_progress','missed'))
      ORDER BY a.due_at, u.name`)
  );
});

module.exports = router;

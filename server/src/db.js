const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const query = async (text, params) => (await pool.query(text, params)).rows;

const migrate = () => pool.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));

const scoreMcq = (questions, choices) =>
  questions.reduce((sum, q, i) => sum + (choices[i] === q.answer ? q.marks : 0), 0);

// MCQ attempts are marked by the server as soon as they are submitted.
async function markMcq() {
  const rows = await query(`
    SELECT t.id, t.choices, a.questions FROM attempts t JOIN assignments a ON a.id = t.assignment_id
    WHERE a.type = 'mcq' AND t.status = 'submitted'`);
  for (const r of rows) {
    await query("UPDATE attempts SET marks=$1, status='graded' WHERE id=$2", [scoreMcq(r.questions, r.choices), r.id]);
  }
}

// Close attempts whose timer ran out: saved work is submitted, an empty one is missed.
async function closeExpired() {
  // Time ran out: close the attempt, tell the teacher about a submission and the student about a miss.
  await pool.query(`
    WITH done AS (
      UPDATE attempts SET
        status = CASE WHEN btrim(answer) <> '' OR answer_link <> '' OR choices <> '{}'::jsonb
                      THEN 'submitted' ELSE 'missed' END,
        submitted_at = deadline
      WHERE status = 'in_progress' AND deadline + INTERVAL '15 seconds' < NOW()
      RETURNING id, user_id, assignment_id, status
    ), teacher_note AS (
      INSERT INTO notifications (user_id, title, body, link, ref)
      SELECT a.created_by, u.name || ' ran out of time on ' || a.title, 'The answer was sent automatically.', '/submissions', 'sub:' || d.id
      FROM done d JOIN assignments a ON a.id = d.assignment_id JOIN users u ON u.id = d.user_id
      WHERE d.status = 'submitted' AND a.created_by IS NOT NULL
      ON CONFLICT DO NOTHING
    )
    INSERT INTO notifications (user_id, title, body, link, ref)
    SELECT d.user_id, 'Time is up: ' || a.title,
           CASE WHEN d.status = 'submitted' THEN 'Your answer was sent automatically.' ELSE 'Nothing was submitted, so it is marked as missed.' END,
           '/results', 'closed:' || d.id
    FROM done d JOIN assignments a ON a.id = d.assignment_id
    ON CONFLICT DO NOTHING`);
  await markMcq();
}
module.exports = { pool, query, migrate, closeExpired, markMcq };

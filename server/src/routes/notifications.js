const router = require("express").Router();
const { query } = require("../db");
const { auth, int } = require("../util");

router.use(auth);

router.get("/", async (req, res) => {
  // Students get a reminder for work due within a day that they have not started.
  if (req.user.role === "student") {
    await query(
      `INSERT INTO notifications (user_id, title, body, link, ref)
       SELECT $1, 'Due soon: ' || a.title, 'Due within 24 hours and you have not started it.', '/assignments', 'due:' || a.id
       FROM assignments a
       WHERE a.due_at > NOW() AND a.due_at < NOW() + INTERVAL '24 hours'
         AND NOT EXISTS (SELECT 1 FROM attempts t WHERE t.assignment_id = a.id AND t.user_id = $1)
       ON CONFLICT DO NOTHING`,
      [req.user.id]
    );
  }
  const items = await query(
    "SELECT id, title, body, link, read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 40",
    [req.user.id]
  );
  const [{ unread }] = await query("SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND NOT read", [req.user.id]);
  res.json({ items, unread });
});

// Mark one notification (id) or all of them as read.
router.post("/read", async (req, res) => {
  if (req.body.id) await query("UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2", [int(req.body.id, "Notification", 1, 2147483647), req.user.id]);
  else await query("UPDATE notifications SET read = TRUE WHERE user_id = $1", [req.user.id]);
  res.json({ ok: true });
});

module.exports = router;

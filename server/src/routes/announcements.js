const router = require("express").Router();
const { query } = require("../db");
const { auth, only, fail, text, int } = require("../util");
const { notify, peopleWith } = require("../notify");

router.use(auth);

router.get("/", async (req, res) => {
  res.json(
    await query(
      `SELECT n.id, n.title, n.body, n.created_at, u.name AS author
       FROM announcements n JOIN users u ON u.id = n.created_by ORDER BY n.created_at DESC LIMIT 50`
    )
  );
});

router.post("/", only("admin"), async (req, res) => {
  const [row] = await query(
    "INSERT INTO announcements (title, body, created_by) VALUES ($1,$2,$3) RETURNING *",
    [text(req.body.title, "Title", 150), text(req.body.body, "Message", 3000), req.user.id]
  );
  await notify(await peopleWith(["student", "admin", "superadmin"], req.user.id), { title: `Announcement: ${row.title}`, body: row.body.slice(0, 140), link: "/announcements", ref: `ann:${row.id}` });
  res.status(201).json(row);
});

router.delete("/:id", only("admin"), async (req, res) => {
  const [row] = await query("DELETE FROM announcements WHERE id=$1 RETURNING id", [int(req.params.id, "Announcement", 1, 2147483647)]);
  if (!row) fail(404, "Announcement not found.");
  res.json(row);
});

module.exports = router;

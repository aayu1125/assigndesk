const { query } = require("./db");

// Add one notification for each person. A failure here must never break the real action.
async function notify(userIds, { title, body = "", link = "/", ref = null }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  try {
    await query(
      `INSERT INTO notifications (user_id, title, body, link, ref)
       SELECT u, $2, $3, $4, $5 FROM unnest($1::int[]) AS u ON CONFLICT DO NOTHING`,
      [ids, String(title).slice(0, 160), String(body).slice(0, 500), link, ref]
    );
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}

const peopleWith = async (roles, exceptId = 0) =>
  (await query("SELECT id FROM users WHERE active AND role = ANY($1) AND id <> $2", [roles, exceptId])).map((r) => r.id);

module.exports = { notify, peopleWith };

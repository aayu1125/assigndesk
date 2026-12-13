require("dotenv").config({ quiet: true });
const bcrypt = require("bcryptjs");
const { migrate, query } = require("./db");

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  console.error("Set DATABASE_URL and JWT_SECRET in server/.env (copy .env.example).");
  process.exit(1);
}

const app = require("./app");
const port = process.env.PORT || 3000;

// Hosts with no command window: ADMIN_EMAIL and ADMIN_PASSWORD make the first administrator once.
async function firstAdministrator() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) return;
  const [{ count }] = await query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'superadmin'");
  if (count) return;
  if (password.length < 8) return console.error("ADMIN_PASSWORD must be at least 8 characters. No administrator was made.");
  await query("INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,'superadmin') ON CONFLICT (email) DO UPDATE SET role='superadmin', active=TRUE",
    ["Administrator", email.toLowerCase(), await bcrypt.hash(password, 10)]);
  console.log("First administrator created. You can remove ADMIN_PASSWORD from the settings now.");
}

migrate()
  .then(firstAdministrator)
  .then(() => app.listen(port, () => console.log(`AssignDesk running on http://localhost:${port}`)))
  .catch((error) => {
    console.error("Could not connect to the database:", error.message);
    process.exit(1);
  });

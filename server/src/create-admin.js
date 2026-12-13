// Usage: npm run create-admin -- "Name" email@example.com "a-strong-password" [administrator]
// Without the last word it makes a teacher account. With "administrator" it makes a school administrator.
require("dotenv").config({ quiet: true });
const bcrypt = require("bcryptjs");
const { pool, query, migrate } = require("./db");

async function main() {
  const [name, email, password, kind] = process.argv.slice(2);
  const role = kind === "administrator" ? "superadmin" : "admin";
  if (!name || !email || !password || password.length < 8)
    throw new Error('Usage: npm run create-admin -- "Name" email "password (8+ characters)"');
  await migrate();
  const [row] = await query(
    `INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,$4)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [name, email.toLowerCase(), await bcrypt.hash(password, 10), role]
  );
  console.log(row ? (role === "superadmin" ? "Administrator" : "Teacher") + " account created." : "That email already exists. Nothing was changed.");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

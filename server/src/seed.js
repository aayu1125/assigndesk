// Fills an EMPTY database with demo accounts and assignments.
require("dotenv").config({ quiet: true });
const bcrypt = require("bcryptjs");
const { pool, query, migrate } = require("./db");

async function main() {
  await migrate();
  const [{ count }] = await query("SELECT COUNT(*)::int AS count FROM users");
  if (count) return console.log("Database already has users. Nothing was changed.");

  const addUser = async (name, email, password, role) =>
    (await query("INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,$4) RETURNING id", [
      name, email, await bcrypt.hash(password, 10), role,
    ]))[0].id;

  await addUser("Demo Administrator", "principal@assigndesk.test", "Principal@12345", "superadmin");
  const admin = await addUser("Demo Teacher", "admin@assigndesk.test", "Admin@12345", "admin");
  const students = [];
  for (const [name, email] of [
    ["Demo Student", "student@assigndesk.test"],
    ["Sita Sharma", "sita@assigndesk.test"],
    ["Ram Thapa", "ram@assigndesk.test"],
    ["Anisha Gurung", "anisha@assigndesk.test"],
  ]) students.push(await addUser(name, email, "Student@12345", "student"));

  const tasks = [
    ["Build a responsive portfolio page", "Web Applications", "Create a one-page portfolio using HTML, CSS and JavaScript. Submit the repository link and describe your layout choices.", "easy", 60, 100, 5],
    ["Design a WLAN for a small office", "Wireless Technology", "Plan access point placement, channels and security for a 12-person office. Justify each choice.", "medium", 90, 50, 3],
    ["Producer-consumer with threads", "Concurrent Programming", "Implement a bounded buffer in Java and explain how you avoid deadlock.", "hard", 120, 100, 9],
    ["Normalise a library database", "Databases", "Take the given library records to third normal form and show each step.", "medium", 45, 40, 1],
  ];
  const ids = [];
  for (const [title, subject, description, difficulty, minutes, marks, days] of tasks) {
    const [row] = await query(
      `INSERT INTO assignments (title,subject,description,difficulty,time_limit_minutes,max_marks,due_at,created_by)
       VALUES ($1,$2,$3,$4,$5,$6, NOW() + $7 * INTERVAL '1 day', $8) RETURNING id`,
      [title, subject, description, difficulty, minutes, marks, days, admin]
    );
    ids.push(row.id);
  }

  const wlan = "I would place two dual band access points on opposite sides of the office and use channels one and six to avoid interference. WPA3 protects the staff network and guests get a separate VLAN.";
  const samples = [
    [students[0], ids[0], "I used CSS grid for the project cards and a single column on phones. The contact form validates input with JavaScript.", "graded", 86, "Clean layout. Add alt text to images.", 4],
    [students[1], ids[1], wlan, "submitted", null, null, 1],
    [students[2], ids[1], wlan.replace("two dual band", "two modern dual band"), "submitted", null, null, 0],
    [students[3], ids[0], "My page has a hero section, a skills list and a gallery built with flexbox.", "graded", 68, "Good start. Improve spacing on mobile.", 2],
    [students[1], ids[3], "1NF removes repeating groups, 2NF removes partial dependencies and 3NF removes transitive dependencies.", "graded", 33, "Show the intermediate tables.", 3],
    [students[2], ids[0], "Portfolio built with semantic HTML and a dark mode toggle.", "graded", 92, "Excellent work.", 5],
  ];
  for (const [user, assignment, answer, status, marks, feedback, ago] of samples) {
    await query(
      `INSERT INTO attempts (user_id,assignment_id,answer,status,marks,feedback,started_at,deadline,submitted_at)
       VALUES ($1,$2,$3,$4,$5,$6, NOW() - $7 * INTERVAL '1 day' - INTERVAL '1 hour',
         NOW() - $7 * INTERVAL '1 day', NOW() - $7 * INTERVAL '1 day')`,
      [user, assignment, answer, status, marks, feedback, ago]
    );
  }
  await query("UPDATE assignments SET ai_allowed = TRUE WHERE id = $1", [ids[3]]);
  await query("INSERT INTO announcements (title, body, created_by) VALUES ($1,$2,$3)", [
    "Welcome to AssignDesk",
    "Open an assignment to see how it is marked. The AI helper on the right works while you write only when your teacher allows it for that assignment.",
    admin,
  ]);
  const rubric = [{ name: "Correct channel and AP plan", marks: 20 }, { name: "Security design", marks: 20 }, { name: "Clear justification", marks: 10 }];
  await query("UPDATE assignments SET criteria=$1 WHERE id=$2", [JSON.stringify(rubric), ids[1]]);
  const questions = [
    { q: "Which HTML tag creates a hyperlink?", options: ["<link>", "<a>", "<href>", "<nav>"], answer: 1, marks: 2 },
    { q: "Which CSS property changes text colour?", options: ["font-color", "text-style", "color", "foreground"], answer: 2, marks: 2 },
    { q: "What does `const` prevent in JavaScript?", options: ["Reassigning the variable", "Changing object properties", "Using it in a loop", "Reading it twice"], answer: 0, marks: 3 },
    { q: "Which HTTP status means Not Found?", options: ["200", "301", "404", "500"], answer: 2, marks: 3 },
  ];
  await query(
    `INSERT INTO assignments (title,subject,description,difficulty,time_limit_minutes,max_marks,due_at,type,questions,created_by)
     VALUES ('Web basics quiz','Web Applications','Choose one answer for each question.','easy',10,10, NOW() + INTERVAL '2 days','mcq',$1,$2)`,
    [JSON.stringify(questions), admin]
  );
  console.log("Demo data added. Teacher: admin@assigndesk.test / Admin@12345  Student: student@assigndesk.test / Student@12345");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

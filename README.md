# AssignDesk

Student assignment management system built with React, Express, PostgreSQL and JWT, with Claude as an AI assistant.

## Features

**Sign-in:** separate Student and Teacher sign-in and registration. Teachers register with a secret code (`TEACHER_CODE` in `server/.env`) so students cannot make themselves teachers. The teacher sees each student's last sign-in.

**Administrator:** a third sign-in for the school. Adds and edits every student, teacher and administrator (name, email, role, new password, turn an account off), manages the subjects list, and can do everything a teacher can. Make the first one with `npm run create-admin -- "Name" email "password" administrator`, or set `ADMIN_EMAIL` and `ADMIN_PASSWORD` on a host with no command window.

**Notifications:** the bell shows what matters: a student submitted (teacher), your work was marked, a new assignment, due-in-24-hours reminders, announcements, and new sign-ups (administrator).

**Teacher:** dashboard with charts and recent activity; builder with a subject dropdown (pick one, or add a new one) for written assignments (optional marking criteria) and multiple-choice quizzes (correct answers, marks per question); submissions table with search, filter and CSV export; marking per criterion with feedback; AI review suggestion; similarity check; links to AI-writing detectors; pending-work and student-progress tables; class gradebook with CSV download; announcements; duplicate an assignment to reuse it; choose per assignment whether the AI helper is allowed while students work.

**Student:** progress dashboard; assignment cards showing the marking criteria before starting; one timed attempt with a circular countdown, draft auto-save and auto-submit; MCQs marked instantly with the correct answers shown afterwards (teacher can turn that off); marks per criterion and feedback; calendar of due dates; AI helper dock on the right edge (see below).

**No marking criteria?** After submitting, the student can ask Claude for an estimated score. The answer is already locked by then, and the estimate is made once and stored.

**General:** left sidebar layout with a phone tab bar, Ctrl+K search, announcement bell, dark mode, rate-limited login and AI, server-side timer and role checks.

## Run it

You need Node.js 20 or newer, and PostgreSQL (or Docker: `docker compose up -d`).

```bash
# 1. Backend
cd server
npm install
cp .env.example .env      # Windows: copy .env.example .env
# edit .env: set DATABASE_URL, JWT_SECRET and TEACHER_CODE
npm run seed              # demo data (empty database only)
npm run dev

# 2. Frontend (second terminal)
cd client
npm install
npm run dev
```

Open http://localhost:5173

Demo accounts from `npm run seed`:

| Role | Email | Password |
|---|---|---|
| Teacher | admin@assigndesk.test | Admin@12345 |
| Student | student@assigndesk.test | Student@12345 |

Do not seed a public deployment. Upgrading from the first version is automatic: the server adds the new columns on start. Create your own teacher instead:
`npm run create-admin -- "Your Name" you@example.com "strong-password"`

## AI assistant

Students open the **AI dock** from the icons on the right edge of any page: Gemini, DeepSeek, ChatGPT or Claude. Each AI keeps its own chat. During a timed assignment the dock works only if the teacher ticked "Let students use the AI helper" for that assignment. Each one works when you add its key to `server/.env`, then restart the server (Ctrl+C, then `npm run dev`). An AI without a key shows as "Not set up".

| AI | Key in `.env` | Where to get it |
|---|---|---|
| Gemini | `GEMINI_API_KEY` | aistudio.google.com (has a free tier with limits) |
| DeepSeek | `DEEPSEEK_API_KEY` | platform.deepseek.com |
| ChatGPT | `OPENAI_API_KEY` | platform.openai.com (API is separate from the ChatGPT website) |
| Claude | `ANTHROPIC_API_KEY` | console.anthropic.com |

Keys are shared by everyone using the app, so a free tier's limit is shared by the whole class. Model names can change; set `GEMINI_MODEL`, `DEEPSEEK_MODEL`, `OPENAI_MODEL` or `ANTHROPIC_MODEL` if a provider retires one. Never put a key in the React code or commit `.env`.

The ChatGPT, DeepSeek and Gemini **websites** cannot be shown inside another site, so the dock links to them as a fallback.

## Production

```bash
cd client && npm run build
cd ../server && npm start     # serves the API and the built app on one port
```

Use a hosted PostgreSQL and set the environment variables on your host. Rate limits are kept in memory, so they suit a single long-running server rather than serverless functions.

## Tests

`TEST_DATABASE_URL=postgres://... npm test` inside `server`. The test **deletes all data** in that database, so use a spare one.

## Limits

- AI-detector sites are external links. Their results are unreliable and are not proof of anything.
- The similarity check compares only answers inside this system, not the internet.
- No file uploads or email notifications yet; students submit text and links.

## Credit

Feature idea based on [AssignMate](https://github.com/keerthikaarava/student-assignment-management-system) by keerthikaarava. The code here was written separately.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  subject VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  difficulty VARCHAR(10) NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  time_limit_minutes INTEGER NOT NULL CHECK (time_limit_minutes BETWEEN 1 AND 1440),
  max_marks INTEGER NOT NULL DEFAULT 100 CHECK (max_marks BETWEEN 1 AND 1000),
  due_at TIMESTAMPTZ NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attempts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deadline TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  answer TEXT NOT NULL DEFAULT '',
  answer_link TEXT NOT NULL DEFAULT '',
  status VARCHAR(12) NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress','submitted','graded','missed')),
  marks INTEGER,
  feedback TEXT,
  UNIQUE (user_id, assignment_id)
);

-- Version 2 columns (safe to run again, and upgrades a version 1 database).
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS type VARCHAR(10) NOT NULL DEFAULT 'written' CHECK (type IN ('written','mcq'));
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS criteria JSONB NOT NULL DEFAULT '[]';
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]';
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS show_answers BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS choices JSONB NOT NULL DEFAULT '{}';
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS criteria_marks JSONB;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS prediction JSONB;

-- Version 3: teachers choose whether the AI helper works during a timed attempt; class announcements.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS ai_allowed BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Version 4: administrator role, turn accounts off, subjects list, notifications.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('student','admin','superadmin'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS subjects (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS subjects_name_unique ON subjects (lower(name));
INSERT INTO subjects (name) SELECT DISTINCT subject FROM assignments ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link VARCHAR(200) NOT NULL DEFAULT '/',
  ref VARCHAR(80),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_ref_unique ON notifications (user_id, ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at DESC);

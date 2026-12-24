PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  matric_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  department TEXT NOT NULL,
  faculty TEXT NOT NULL,
  academic_level INTEGER NOT NULL
    CHECK (academic_level IN (100, 200, 300, 400, 500, 600)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS administrators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  title TEXT NOT NULL,
  credit_units INTEGER NOT NULL CHECK (credit_units > 0),
  department TEXT NOT NULL,
  academic_level INTEGER NOT NULL
    CHECK (academic_level IN (100, 200, 300, 400, 500, 600)),
  semester TEXT NOT NULL CHECK (semester IN ('First', 'Second')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  course_id INTEGER NOT NULL,
  registered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (student_id, course_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_courses_level
ON courses(academic_level);

CREATE INDEX IF NOT EXISTS idx_registrations_student
ON registrations(student_id);

CREATE INDEX IF NOT EXISTS idx_registrations_course
ON registrations(course_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expiry
ON sessions(expires_at);

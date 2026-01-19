-- Migration number: 0001 	 2026-01-19T02:24:34.620Z
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  title TEXT,
  body TEXT NOT NULL,
  author TEXT,
  url TEXT
);

CREATE TABLE IF NOT EXISTS analysis (
  feedback_id TEXT PRIMARY KEY,
  sentiment TEXT,
  urgency INTEGER,
  themes TEXT,
  summary TEXT,
  analyzed_at TEXT,
  model TEXT,
  FOREIGN KEY (feedback_id) REFERENCES feedback(id)
);
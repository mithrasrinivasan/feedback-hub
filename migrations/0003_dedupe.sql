-- 1) Remove duplicate feedback rows (keep the earliest rowid per (source,title,body))
--    remove analysis rows that reference deleted feedback.

DELETE FROM analysis
WHERE feedback_id IN (
  SELECT f.id
  FROM feedback f
  JOIN (
    SELECT source, title, body, MIN(rowid) AS keep_rowid
    FROM feedback
    GROUP BY source, title, body
    HAVING COUNT(*) > 1
  ) d
  ON f.source = d.source AND f.title = d.title AND f.body = d.body
  WHERE f.rowid != d.keep_rowid
);

DELETE FROM feedback
WHERE rowid IN (
  SELECT f.rowid
  FROM feedback f
  JOIN (
    SELECT source, title, body, MIN(rowid) AS keep_rowid
    FROM feedback
    GROUP BY source, title, body
    HAVING COUNT(*) > 1
  ) d
  ON f.source = d.source AND f.title = d.title AND f.body = d.body
  WHERE f.rowid != d.keep_rowid
);

-- 2) Enforce dedupe going forward
CREATE UNIQUE INDEX IF NOT EXISTS feedback_unique_source_title_body
ON feedback(source, title, body);
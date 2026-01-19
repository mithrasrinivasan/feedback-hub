-- Migration number: 0002 	 2026-01-19T03:06:43.298Z
ALTER TABLE feedback ADD COLUMN status TEXT DEFAULT 'new';

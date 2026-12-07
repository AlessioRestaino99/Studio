CREATE TABLE login_attempts (id TEXT PRIMARY KEY, created INTEGER NOT NULL);
CREATE INDEX login_attempt_date ON login_attempts(created);

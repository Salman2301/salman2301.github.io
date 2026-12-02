-- Files kept in R2 (files.ts): images and attachments in notes. The bytes are
-- in the FILES bucket under `key`; this row says whose they are, so each
-- workspace has a quota and only its own token can delete them.
CREATE TABLE IF NOT EXISTS files (
  id         TEXT PRIMARY KEY,          -- random, also the public address
  workspace  TEXT NOT NULL,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS files_by_workspace ON files (workspace, created_at DESC);

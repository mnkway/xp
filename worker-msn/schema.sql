CREATE TABLE IF NOT EXISTS msn (
  sender     TEXT NOT NULL,     -- hash salé de l'IP, jamais l'IP
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS msn_by_sender ON msn (sender);

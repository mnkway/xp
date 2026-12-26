CREATE TABLE IF NOT EXISTS votes (
  game_id    TEXT NOT NULL,     -- identifiant Wikidata, ex. Q17154554
  label      TEXT NOT NULL,     -- nom fourni par Wikidata, jamais par le visiteur
  voter      TEXT NOT NULL,     -- hash salé de l'IP, jamais l'IP
  created_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, voter)
);
CREATE INDEX IF NOT EXISTS votes_by_voter ON votes (voter, created_at);

-- Jeux refusés : INSERT INTO blocked VALUES ('Q123');
CREATE TABLE IF NOT EXISTS blocked (game_id TEXT PRIMARY KEY);

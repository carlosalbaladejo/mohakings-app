CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  photo TEXT
);

CREATE TABLE matches (
  date TEXT PRIMARY KEY,
  sides TEXT NOT NULL
);

CREATE TABLE publications (
  kind TEXT NOT NULL CHECK (kind IN ('convocatoria', 'alineacion', 'puntos')),
  date TEXT NOT NULL,
  roster TEXT,
  revision TEXT NOT NULL UNIQUE,
  publication_order INTEGER NOT NULL,
  PRIMARY KEY (kind, date)
);

CREATE TABLE media (
  revision TEXT NOT NULL,
  part INTEGER NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  contents TEXT NOT NULL,
  PRIMARY KEY (revision, part)
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);

-- Empty league with editable slots, not the LAN roster or demo results.
WITH RECURSIVE slots(id) AS (
  VALUES (0) UNION ALL SELECT id + 1 FROM slots WHERE id < 23
)
INSERT INTO players (id, name)
SELECT id, 'Jugador ' || (id + 1) FROM slots;

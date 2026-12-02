ALTER TABLE publications RENAME TO previous_publications;

CREATE TABLE publications (
  kind TEXT NOT NULL CHECK (kind IN ('convocatoria', 'alineacion', 'puntos', 'generica')),
  date TEXT NOT NULL,
  roster TEXT,
  revision TEXT NOT NULL UNIQUE,
  publication_order INTEGER NOT NULL,
  title TEXT,
  body TEXT,
  PRIMARY KEY (kind, date),
  CHECK (kind != 'generica' OR (title IS NOT NULL AND body IS NOT NULL))
);

INSERT INTO publications (kind, date, roster, revision, publication_order)
SELECT kind, date, roster, revision, publication_order FROM previous_publications;
DROP TABLE previous_publications;

CREATE TABLE stat_totals (
  source_key TEXT PRIMARY KEY,
  player_id INTEGER UNIQUE REFERENCES players(id),
  name TEXT,
  goals INTEGER CHECK (goals >= 0),
  assists INTEGER CHECK (assists >= 0),
  CHECK (player_id IS NOT NULL OR name IS NOT NULL)
);

CREATE TABLE league_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);

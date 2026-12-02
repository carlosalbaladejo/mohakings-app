-- Historical points sheets are snapshots, not results to add to the season baseline.
CREATE TABLE archived_rounds (
  round INTEGER PRIMARY KEY CHECK (round > 0),
  date TEXT,
  revision TEXT NOT NULL UNIQUE,
  sides TEXT NOT NULL CHECK (json_valid(sides) AND json_array_length(sides) = 2)
);

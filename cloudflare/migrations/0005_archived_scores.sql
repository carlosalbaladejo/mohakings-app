CREATE TABLE archived_scores (
  round INTEGER PRIMARY KEY CHECK (round > 0),
  black_goals INTEGER NOT NULL CHECK (black_goals >= 0),
  white_goals INTEGER NOT NULL CHECK (white_goals >= 0)
);

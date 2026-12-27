-- A player is a hash of the random secret kept on their device. There is nothing else to know them by.
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- One lap per player, place, car and surface: the best. The id stays the same when it is beaten, so links keep working.
CREATE TABLE laps (
  id TEXT NOT NULL UNIQUE,
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  place TEXT NOT NULL,
  car TEXT NOT NULL,
  surface TEXT NOT NULL,
  -- Fingerprint of the road it was driven on. When a road changes, its old laps leave the board.
  course INTEGER NOT NULL,
  micros INTEGER NOT NULL,
  colour INTEGER NOT NULL,
  time TEXT NOT NULL,
  weather TEXT NOT NULL,
  at INTEGER NOT NULL,
  ghost TEXT NOT NULL,
  PRIMARY KEY (player, place, car, surface)
) STRICT;
CREATE INDEX laps_board ON laps (place, car, surface, course, micros, at);

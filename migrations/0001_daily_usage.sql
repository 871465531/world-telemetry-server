CREATE TABLE daily_totals (
  day TEXT NOT NULL,
  host TEXT NOT NULL CHECK (host IN ('cortico', 'other')),
  reports INTEGER NOT NULL CHECK (reports BETWEEN 1 AND 250),
  dau INTEGER NOT NULL CHECK (dau BETWEEN 0 AND reports),
  PRIMARY KEY (day, host)
) WITHOUT ROWID;

CREATE TABLE daily_metrics (
  day TEXT NOT NULL,
  host TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN (
    'motion_preview', 'pack_import', 'dance_start', 'pendant_attach', 'window_test',
    'model_import', 'model_import.attempt', 'model_import.success', 'model_import.input',
    'model_import.io', 'model_import.other'
  )),
  installs INTEGER NOT NULL CHECK (installs BETWEEN 1 AND 250),
  frequency INTEGER NOT NULL CHECK (frequency BETWEEN 0 AND installs * 65535),
  PRIMARY KEY (day, host, metric),
  FOREIGN KEY (day, host) REFERENCES daily_totals(day, host) ON DELETE CASCADE
) WITHOUT ROWID;

-- A pending row exists only within the transaction that applies its counters.
CREATE TABLE receipts (
  day TEXT NOT NULL,
  key_hash TEXT NOT NULL CHECK (length(key_hash) = 64),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 64),
  pending INTEGER NOT NULL CHECK (pending IN (0, 1)),
  PRIMARY KEY (day, key_hash)
) WITHOUT ROWID;

CREATE TABLE circlepot.request_limits (
  scope text NOT NULL,
  subject_hash text NOT NULL CHECK (subject_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (scope, subject_hash)
);
--> statement-breakpoint
CREATE INDEX request_limits_window_idx ON circlepot.request_limits (window_started_at);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'circlepot_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON circlepot.request_limits TO circlepot_runtime;
  END IF;
END $$;

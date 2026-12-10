CREATE TABLE circlepot.demo_sessions (
  session_id text PRIMARY KEY CHECK (session_id ~ '^[0-9a-f]{48}$'),
  audit_id text NOT NULL UNIQUE CHECK (audit_id ~ '^[0-9a-f]{48}$'),
  state jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (session_id <> audit_id)
);
--> statement-breakpoint
CREATE INDEX demo_sessions_expiry_idx ON circlepot.demo_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE circlepot.runtime_checks (
  service text PRIMARY KEY CHECK (service IN ('STELLAR', 'SCHEDULED_TICK', 'MANUAL_TICK')),
  outcome text NOT NULL CHECK (outcome IN ('OK', 'ERROR')),
  checked_at timestamptz NOT NULL,
  last_success_at timestamptz,
  CHECK (last_success_at IS NULL OR last_success_at <= checked_at)
);

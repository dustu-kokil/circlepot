CREATE SCHEMA circlepot;
--> statement-breakpoint
REVOKE ALL ON SCHEMA circlepot FROM PUBLIC;
--> statement-breakpoint

CREATE TABLE circlepot.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  created_at timestamptz NOT NULL
);
--> statement-breakpoint

CREATE TABLE circlepot.circles (
  id uuid PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES circlepot.profiles(user_id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 70),
  audit_slug text NOT NULL UNIQUE,
  member_count integer NOT NULL CHECK (member_count BETWEEN 2 AND 12),
  contribution_stroops bigint NOT NULL CHECK (contribution_stroops > 0),
  period text NOT NULL CHECK (period IN ('WEEKLY', 'MONTHLY')),
  time_zone text NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 64),
  grace_days integer NOT NULL CHECK (grace_days BETWEEN 0 AND 30),
  approval_threshold integer NOT NULL CHECK (approval_threshold > member_count / 2 AND approval_threshold BETWEEN 2 AND member_count),
  status text NOT NULL CHECK (status IN ('FORMING', 'PROVISIONING', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  mode text NOT NULL CHECK (mode = 'TESTNET'),
  created_at timestamptz NOT NULL,
  started_at timestamptz,
  CHECK (contribution_stroops <= 9223372036854775807 / member_count),
  CHECK (status NOT IN ('PROVISIONING', 'ACTIVE', 'COMPLETED') OR started_at IS NOT NULL)
);
--> statement-breakpoint

CREATE TABLE circlepot.members (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circlepot.circles(id),
  user_id uuid NOT NULL REFERENCES circlepot.profiles(user_id),
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 12),
  destination text NOT NULL CHECK (destination = 'vietqr-demo'),
  destination_confirmed_at timestamptz NOT NULL,
  destination_locked_at timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX members_circle_user_key ON circlepot.members (circle_id, user_id);
--> statement-breakpoint
CREATE UNIQUE INDEX members_circle_slot_key ON circlepot.members (circle_id, slot);
--> statement-breakpoint
CREATE INDEX members_user_idx ON circlepot.members (user_id);
--> statement-breakpoint

CREATE TABLE circlepot.invitations (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circlepot.circles(id),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  use_limit integer NOT NULL CHECK (use_limit > 0),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count BETWEEN 0 AND use_limit),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  revoked_at timestamptz
);
--> statement-breakpoint
CREATE INDEX invitations_circle_idx ON circlepot.invitations (circle_id);
--> statement-breakpoint

CREATE TABLE circlepot.events (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circlepot.circles(id),
  actor_id uuid NOT NULL REFERENCES circlepot.profiles(user_id),
  type text NOT NULL CHECK (type IN ('CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED')),
  created_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX events_circle_time_idx ON circlepot.events (circle_id, created_at);
--> statement-breakpoint

CREATE TABLE circlepot.jobs (
  id uuid PRIMARY KEY,
  business_key text NOT NULL UNIQUE,
  kind text NOT NULL,
  target_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
  run_after timestamptz NOT NULL,
  lease_expiry timestamptz,
  execution_token uuid,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error text
);
--> statement-breakpoint
CREATE INDEX jobs_due_idx ON circlepot.jobs (state, run_after);

ALTER TABLE circlepot.profiles DROP CONSTRAINT profiles_user_id_fkey;
--> statement-breakpoint
CREATE TABLE circlepot.wallet_identities (
  address text PRIMARY KEY CHECK (address ~ '^G[A-Z2-7]{55}$'),
  user_id uuid NOT NULL UNIQUE REFERENCES circlepot.profiles(user_id),
  created_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE circlepot.wallet_login_challenges (
  browser_hash text PRIMARY KEY CHECK (browser_hash ~ '^[a-f0-9]{64}$'),
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^[a-f0-9]{64}$'),
  address text NOT NULL CHECK (address ~ '^G[A-Z2-7]{55}$'),
  link_user_id uuid,
  expires_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX wallet_login_challenges_expiry_idx ON circlepot.wallet_login_challenges (expires_at);
--> statement-breakpoint
CREATE TABLE circlepot.wallet_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid NOT NULL REFERENCES circlepot.profiles(user_id),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
--> statement-breakpoint
CREATE INDEX wallet_sessions_user_idx ON circlepot.wallet_sessions (user_id);
--> statement-breakpoint
CREATE INDEX wallet_sessions_expiry_idx ON circlepot.wallet_sessions (expires_at);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'circlepot_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON circlepot.wallet_identities TO circlepot_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON circlepot.wallet_login_challenges, circlepot.wallet_sessions TO circlepot_runtime;
  END IF;
END $$;

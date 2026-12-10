CREATE TABLE circlepot.wallets (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL UNIQUE REFERENCES circlepot.circles(id),
  address text NOT NULL UNIQUE CHECK (address ~ '^G[A-Z2-7]{55}$'),
  custody_reference text NOT NULL CHECK (char_length(custody_reference) BETWEEN 1 AND 120),
  asset_issuer text NOT NULL CHECK (asset_issuer ~ '^G[A-Z2-7]{55}$'),
  status text NOT NULL CHECK (status IN ('VERIFYING', 'READY')),
  cursor text CHECK (cursor ~ '^[0-9]{1,20}$'),
  checked_ledger integer CHECK (checked_ledger > 0),
  checked_ledger_hash text CHECK (checked_ledger_hash ~ '^[0-9a-f]{64}$'),
  ready_at timestamptz,
  CHECK (status <> 'READY' OR (cursor IS NOT NULL AND checked_ledger IS NOT NULL AND checked_ledger_hash IS NOT NULL AND ready_at IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE circlepot.rounds (
  id uuid PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circlepot.circles(id),
  round_number integer NOT NULL CHECK (round_number > 0),
  winner_member_id uuid NOT NULL REFERENCES circlepot.members(id),
  opened_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL CHECK (due_at > opened_at),
  grace_ends_at timestamptz NOT NULL CHECK (grace_ends_at >= due_at),
  funded_at timestamptz,
  status text NOT NULL CHECK (status IN ('OPEN', 'LATE', 'ON_HOLD', 'FUNDED', 'PAID'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX rounds_circle_number_key ON circlepot.rounds (circle_id, round_number);
--> statement-breakpoint
CREATE UNIQUE INDEX rounds_one_active_key ON circlepot.rounds (circle_id) WHERE status <> 'PAID';
--> statement-breakpoint
CREATE TABLE circlepot.round_members (
  id uuid PRIMARY KEY,
  round_id uuid NOT NULL REFERENCES circlepot.rounds(id),
  member_id uuid NOT NULL REFERENCES circlepot.members(id),
  wallet_id uuid NOT NULL REFERENCES circlepot.wallets(id),
  memo text NOT NULL CHECK (octet_length(memo) BETWEEN 1 AND 28),
  expected_stroops bigint NOT NULL CHECK (expected_stroops > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX round_members_round_member_key ON circlepot.round_members (round_id, member_id);
--> statement-breakpoint
CREATE UNIQUE INDEX round_members_wallet_memo_key ON circlepot.round_members (wallet_id, memo);
--> statement-breakpoint
CREATE TABLE circlepot.ledger_payments (
  id uuid PRIMARY KEY,
  wallet_id uuid NOT NULL REFERENCES circlepot.wallets(id),
  round_id uuid REFERENCES circlepot.rounds(id),
  operation_id text NOT NULL UNIQUE CHECK (operation_id ~ '^[0-9]{1,20}$'),
  cursor text NOT NULL CHECK (cursor ~ '^[0-9]{1,20}$'),
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^[0-9a-f]{64}$'),
  asset_code text,
  asset_issuer text,
  amount_stroops bigint NOT NULL CHECK (amount_stroops > 0),
  ledger_closed_at timestamptz NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('MATCHED', 'DUPLICATE', 'WRONG_ASSET', 'WRONG_AMOUNT', 'MISSING_MEMO', 'UNKNOWN_MEMO', 'OUT_OF_WINDOW', 'ROUND_CLOSED'))
);
--> statement-breakpoint
CREATE INDEX ledger_payments_wallet_time_idx ON circlepot.ledger_payments (wallet_id, ledger_closed_at);
--> statement-breakpoint
CREATE TABLE circlepot.contributions (
  id uuid PRIMARY KEY,
  round_member_id uuid NOT NULL UNIQUE REFERENCES circlepot.round_members(id),
  payment_id uuid NOT NULL UNIQUE REFERENCES circlepot.ledger_payments(id)
);
--> statement-breakpoint
ALTER TABLE circlepot.events
  ALTER COLUMN actor_id DROP NOT NULL,
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN (
    'CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED', 'WALLET_READY', 'PAYMENT_MATCHED', 'ROUND_LATE', 'ROUND_HELD', 'ROUND_FUNDED'
  ));

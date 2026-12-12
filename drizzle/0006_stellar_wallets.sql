ALTER TABLE circlepot.profiles
  ADD COLUMN testnet_address text CHECK (testnet_address ~ '^G[A-Z2-7]{55}$'),
  ADD COLUMN wallet_challenge text,
  ADD COLUMN wallet_challenge_expires_at timestamptz;
--> statement-breakpoint
ALTER TABLE circlepot.members DROP CONSTRAINT members_destination_check,
  ADD CONSTRAINT members_destination_check CHECK (destination = 'vietqr-demo' OR destination ~ '^G[A-Z2-7]{55}$');
--> statement-breakpoint
CREATE UNIQUE INDEX members_circle_wallet_key ON circlepot.members (circle_id, destination) WHERE destination <> 'vietqr-demo';
--> statement-breakpoint
ALTER TABLE circlepot.round_members
  ADD COLUMN payment_xdr text,
  ADD COLUMN payment_expires_at timestamptz,
  ADD CHECK ((payment_xdr IS NULL) = (payment_expires_at IS NULL));
--> statement-breakpoint
ALTER TABLE circlepot.ledger_payments DROP CONSTRAINT ledger_payments_outcome_check,
  ADD CONSTRAINT ledger_payments_outcome_check CHECK (outcome IN ('MATCHED', 'DUPLICATE', 'WRONG_ASSET', 'WRONG_AMOUNT', 'WRONG_SENDER', 'MISSING_MEMO', 'UNKNOWN_MEMO', 'OUT_OF_WINDOW', 'ROUND_CLOSED'));
--> statement-breakpoint
ALTER TABLE circlepot.payout_revisions DROP CONSTRAINT payout_revisions_destination_check,
  ADD CONSTRAINT payout_revisions_destination_check CHECK (destination = 'vietqr-demo' OR destination ~ '^G[A-Z2-7]{55}$');
--> statement-breakpoint
ALTER TABLE circlepot.payout_revisions DROP CONSTRAINT payout_revisions_currency_check,
  ADD CONSTRAINT payout_revisions_currency_check CHECK (currency IN ('VND', 'USDC'));
--> statement-breakpoint
ALTER TABLE circlepot.payout_intents
  DROP CONSTRAINT payout_intents_mode_check,
  ADD CHECK (mode IN ('REHEARSAL', 'STELLAR')),
  DROP CONSTRAINT payout_intents_status_check,
  ADD CHECK (status IN ('AWAITING_APPROVAL', 'APPROVED', 'DECLINED', 'BLOCKED', 'SETTLED')),
  ADD COLUMN transaction_hash text UNIQUE CHECK (transaction_hash ~ '^[a-f0-9]{64}$'),
  ADD COLUMN settled_at timestamptz,
  ADD COLUMN payment_xdr text,
  ADD COLUMN payment_expires_at timestamptz,
  ADD CHECK ((payment_xdr IS NULL) = (payment_expires_at IS NULL)),
  ADD CHECK ((status = 'SETTLED') = (transaction_hash IS NOT NULL AND settled_at IS NOT NULL));
--> statement-breakpoint
ALTER TABLE circlepot.events
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN (
    'CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED', 'WALLET_READY', 'PAYMENT_MATCHED', 'ROUND_LATE', 'ROUND_HELD', 'ROUND_FUNDED',
    'PAYOUT_PROPOSED', 'PAYOUT_VOTED', 'PAYOUT_APPROVED', 'PAYOUT_DECLINED', 'PAYOUT_BLOCKED', 'PAYOUT_SETTLED'
  ));

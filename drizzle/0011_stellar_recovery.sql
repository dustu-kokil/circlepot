ALTER TABLE circlepot.circles
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN recovery_reason text CHECK (recovery_reason IN ('MISSED_CONTRIBUTION', 'DECLINED_PAYOUT', 'CUSTODY_LOSS')),
  ADD CONSTRAINT circles_recovery_state_check CHECK (
    (cancelled_at IS NULL AND recovery_reason IS NULL) OR
    (status = 'CANCELLED' AND cancelled_at IS NOT NULL AND recovery_reason IS NOT NULL)
  );
--> statement-breakpoint
ALTER TABLE circlepot.ledger_payments ADD CONSTRAINT ledger_payments_id_wallet_key UNIQUE (id, wallet_id);
--> statement-breakpoint
CREATE TABLE circlepot.stellar_refunds (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL,
  wallet_id uuid NOT NULL REFERENCES circlepot.wallets(id),
  status text NOT NULL CHECK (status IN ('PREPARED', 'SETTLED', 'RELEASED')),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^[0-9a-f]{64}$'),
  payment_xdr text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  settled_at timestamptz,
  FOREIGN KEY (payment_id, wallet_id) REFERENCES circlepot.ledger_payments(id, wallet_id),
  CHECK ((status = 'SETTLED') = (settled_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX stellar_refunds_payment_key ON circlepot.stellar_refunds(payment_id) WHERE status <> 'RELEASED';
--> statement-breakpoint
CREATE UNIQUE INDEX stellar_refunds_wallet_pending_key ON circlepot.stellar_refunds(wallet_id) WHERE status = 'PREPARED';
--> statement-breakpoint
CREATE INDEX stellar_refunds_wallet_receipts_idx ON circlepot.stellar_refunds(wallet_id, settled_at DESC) WHERE status = 'SETTLED';
--> statement-breakpoint
ALTER TABLE circlepot.events
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN (
    'CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED', 'WALLET_READY', 'PAYMENT_MATCHED', 'ROUND_LATE', 'ROUND_HELD', 'ROUND_REOPENED', 'ROUND_FUNDED',
    'PAYOUT_PROPOSED', 'PAYOUT_VOTED', 'PAYOUT_APPROVED', 'PAYOUT_DECLINED', 'PAYOUT_BLOCKED', 'PAYOUT_SETTLED',
    'CIRCLE_CANCELLED', 'REFUND_SETTLED'
  ));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'circlepot_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON circlepot.stellar_refunds TO circlepot_runtime;
  END IF;
END $$;

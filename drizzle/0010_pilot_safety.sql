ALTER TABLE circlepot.circles ADD COLUMN audit_shared boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE circlepot.circles SET audit_shared = true WHERE audit_listed;
--> statement-breakpoint
UPDATE circlepot.circles SET audit_slug = replace(gen_random_uuid()::text, '-', '') || left(replace(gen_random_uuid()::text, '-', ''), 16)
WHERE NOT audit_shared;
--> statement-breakpoint
ALTER TABLE circlepot.circles ADD CONSTRAINT circles_audit_listing_requires_sharing CHECK (NOT audit_listed OR audit_shared);
--> statement-breakpoint
ALTER TABLE circlepot.wallets
  ADD COLUMN custody_mode text NOT NULL DEFAULT 'SUPERVISED'
  CHECK (custody_mode IN ('SUPERVISED', 'MEMBER_MULTISIG'));
--> statement-breakpoint
ALTER TABLE circlepot.rounds
  ADD COLUMN reopened_at timestamptz,
  ADD COLUMN reopened_until timestamptz,
  ADD CONSTRAINT rounds_reopened_window_check CHECK (
    (reopened_at IS NULL AND reopened_until IS NULL) OR
    (reopened_at IS NOT NULL AND reopened_until IS NOT NULL AND reopened_at > grace_ends_at AND reopened_until > reopened_at)
  );
--> statement-breakpoint
ALTER TABLE circlepot.events
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN (
    'CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED', 'WALLET_READY', 'PAYMENT_MATCHED', 'ROUND_LATE', 'ROUND_HELD', 'ROUND_REOPENED', 'ROUND_FUNDED',
    'PAYOUT_PROPOSED', 'PAYOUT_VOTED', 'PAYOUT_APPROVED', 'PAYOUT_DECLINED', 'PAYOUT_BLOCKED', 'PAYOUT_SETTLED'
  ));

CREATE TABLE circlepot.payout_intents (
  id uuid PRIMARY KEY,
  round_id uuid NOT NULL UNIQUE REFERENCES circlepot.rounds(id),
  recipient_member_id uuid NOT NULL REFERENCES circlepot.members(id),
  mode text NOT NULL CHECK (mode = 'REHEARSAL'),
  status text NOT NULL CHECK (status IN ('AWAITING_APPROVAL', 'APPROVED', 'DECLINED', 'BLOCKED')),
  active_revision integer NOT NULL CHECK (active_revision > 0),
  created_at timestamptz NOT NULL,
  approved_at timestamptz,
  blocked_at timestamptz,
  CHECK (status NOT IN ('APPROVED', 'BLOCKED') OR approved_at IS NOT NULL),
  CHECK (status <> 'BLOCKED' OR blocked_at IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE circlepot.payout_revisions (
  id uuid PRIMARY KEY,
  intent_id uuid NOT NULL REFERENCES circlepot.payout_intents(id),
  revision_number integer NOT NULL CHECK (revision_number > 0),
  destination text NOT NULL CHECK (destination = 'vietqr-demo'),
  gross_stroops bigint NOT NULL CHECK (gross_stroops > 0),
  estimated_fee_stroops bigint NOT NULL CHECK (estimated_fee_stroops BETWEEN 0 AND gross_stroops),
  estimated_local_minor bigint NOT NULL CHECK (estimated_local_minor >= 0),
  minimum_local_minor bigint NOT NULL CHECK (minimum_local_minor BETWEEN 0 AND estimated_local_minor),
  currency text NOT NULL CHECK (currency = 'VND'),
  approval_threshold integer NOT NULL CHECK (approval_threshold >= 2),
  eligible_count integer NOT NULL CHECK (approval_threshold > eligible_count / 2 AND approval_threshold <= eligible_count),
  created_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX payout_revisions_intent_number_key ON circlepot.payout_revisions (intent_id, revision_number);
--> statement-breakpoint
CREATE TABLE circlepot.payout_votes (
  id uuid PRIMARY KEY,
  revision_id uuid NOT NULL REFERENCES circlepot.payout_revisions(id),
  round_member_id uuid NOT NULL REFERENCES circlepot.round_members(id),
  decision text NOT NULL CHECK (decision IN ('APPROVE', 'REJECT')),
  created_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX payout_votes_revision_member_key ON circlepot.payout_votes (revision_id, round_member_id);
--> statement-breakpoint
ALTER TABLE circlepot.events
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN (
    'CIRCLE_CREATED', 'MEMBER_JOINED', 'CIRCLE_STARTED', 'WALLET_READY', 'PAYMENT_MATCHED', 'ROUND_LATE', 'ROUND_HELD', 'ROUND_FUNDED',
    'PAYOUT_PROPOSED', 'PAYOUT_VOTED', 'PAYOUT_APPROVED', 'PAYOUT_DECLINED', 'PAYOUT_BLOCKED'
  ));
--> statement-breakpoint
INSERT INTO circlepot.jobs (id, business_key, kind, target_id, state, run_after)
SELECT gen_random_uuid(), 'prepare-payout:' || rounds.id, 'PREPARE_PAYOUT', rounds.id, 'PENDING', now()
FROM circlepot.rounds AS rounds
JOIN circlepot.circles AS circles ON circles.id = rounds.circle_id
WHERE rounds.status = 'FUNDED' AND circles.status = 'ACTIVE'
ON CONFLICT (business_key) DO NOTHING;

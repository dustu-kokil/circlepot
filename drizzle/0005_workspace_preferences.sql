ALTER TABLE circlepot.circles ADD COLUMN audit_listed boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX circles_public_audit_idx ON circlepot.circles (created_at DESC) WHERE audit_listed;
--> statement-breakpoint
ALTER TABLE circlepot.profiles
  ADD COLUMN email_reminders jsonb DEFAULT '{"due":false,"approval":false,"payout":false}'::jsonb NOT NULL,
  ADD COLUMN passport_slug text UNIQUE CHECK (passport_slug ~ '^[a-f0-9]{48}$');

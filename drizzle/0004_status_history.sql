CREATE TABLE circlepot.runtime_check_hours (
  service text NOT NULL CHECK (service IN ('STELLAR', 'SCHEDULED_TICK')),
  hour timestamptz NOT NULL,
  had_error boolean NOT NULL,
  PRIMARY KEY (service, hour)
);
--> statement-breakpoint
INSERT INTO circlepot.runtime_check_hours (service, hour, had_error)
SELECT service, date_trunc('hour', checked_at, 'UTC'), outcome = 'ERROR'
FROM circlepot.runtime_checks
WHERE service IN ('STELLAR', 'SCHEDULED_TICK')
  AND checked_at >= now() - interval '24 hours';

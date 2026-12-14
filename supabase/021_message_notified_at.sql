-- 021: Record when each job-thread message's email went out.
-- The portal stamps notified_at after the email is accepted. The daily job (/api/cron/todo-reminders) re-sends any
-- message still unstamped ten minutes after it was posted, so a failed or interrupted email is never lost silently.

alter table messages add column if not exists notified_at timestamptz;

-- Everything posted before this change counts as handled, so the daily job does not email old messages.
update messages set notified_at = created_at where notified_at is null;

create index if not exists messages_unnotified_idx on messages (created_at) where notified_at is null;

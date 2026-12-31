-- 023: "Ready to review" email for a change order.
-- notify_on: the day the client should be emailed that the change order is waiting for them (null = no email).
-- client_notified_at: when that email went out, so it is only ever sent once.
alter table change_orders add column if not exists notify_on date;
alter table change_orders add column if not exists client_notified_at timestamptz;

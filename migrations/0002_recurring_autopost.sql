-- Recurring income and outgoings can now post themselves as transactions on their due date.
ALTER TABLE recurring_schedules ADD COLUMN IF NOT EXISTS auto_post BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE recurring_schedules ADD COLUMN IF NOT EXISTS last_posted_on DATE;
-- One posted transaction per schedule per due date, so a retry can never double-post.
CREATE UNIQUE INDEX IF NOT EXISTS transactions_recurring_once
  ON transactions (recurring_id, occurred_on) WHERE recurring_id IS NOT NULL;

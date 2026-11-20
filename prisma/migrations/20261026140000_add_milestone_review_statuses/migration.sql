-- Add the two milestone statuses Unit 11 specifies but the enum was missing.
--
-- The spec's status list is: planned, active, blocked, ready for review,
-- approved, complete. The enum had PLANNED, IN_PROGRESS (active), BLOCKED and
-- COMPLETE, so there was no way to say a milestone was waiting on client
-- review or had been approved. Without READY_FOR_REVIEW there is also nothing
-- for approval eligibility to check, which is why the approval path accepted
-- any milestone regardless of its state.
--
-- Values are appended, so every existing row keeps its current status. No data
-- is rewritten.
ALTER TYPE "MilestoneStatus" ADD VALUE IF NOT EXISTS 'READY_FOR_REVIEW';
ALTER TYPE "MilestoneStatus" ADD VALUE IF NOT EXISTS 'APPROVED';

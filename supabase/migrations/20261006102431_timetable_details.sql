-- Additive only. Existing events retain their prior attendance/planning behavior.
-- Production execution requires a separate explicit instruction.
ALTER TABLE semester."timetableEvents"
  ADD COLUMN title text NOT NULL DEFAULT '' CHECK (length(title) <= 300),
  ADD COLUMN notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
  ADD COLUMN timezone text NOT NULL DEFAULT 'Europe/Berlin' CHECK (timezone = 'Europe/Berlin'),
  ADD COLUMN attendance text NOT NULL DEFAULT 'attend' CHECK (attendance IN ('attend', 'tentative', 'information'));
-- RLS, grants, owner/module constraints and all existing data remain intact.

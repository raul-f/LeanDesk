-- Resolve the deferred active-document check on a fresh 001 seed.
SET CONSTRAINTS ALL IMMEDIATE;
-- Lock this row for all Playground mutations. Never reuse a generation.
ALTER TABLE playground_state
  ADD COLUMN writer uuid,
  ADD COLUMN lease_until timestamptz,
  ADD COLUMN generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0),
  ADD CONSTRAINT valid_lease CHECK ((writer IS NULL) = (lease_until IS NULL));

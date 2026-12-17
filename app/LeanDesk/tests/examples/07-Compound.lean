-- 07 · One compound tactic
-- The tactic distributes assumption across both branches.
-- Expect one tactic row after the initial state, with no goals left.
example (P Q : Prop) (hp : P) (hq : Q) : P ∧ Q := by
  constructor <;> assumption

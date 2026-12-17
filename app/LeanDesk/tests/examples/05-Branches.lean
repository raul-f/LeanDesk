-- 05 · Two goals and focused branches
-- In Trace, count the open goals after each row. Expect 1, 2, 1, 0.
-- The first bullet closes its own branch. The other branch still needs a proof.
example (P Q : Prop) (h : P ∧ Q) : Q ∧ P := by
  constructor
  · exact h.right
  · exact h.left

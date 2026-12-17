-- 19 · Intentional syntax error
-- A closing bracket is missing. Add ] to the last line.
-- Check that the error clears and the repaired Trace ends with no goals.
example (n m : Nat) (h : n = m) : n + 1 = m + 1 := by
  rw [h

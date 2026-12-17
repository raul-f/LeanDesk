-- 18 · Intentional type error
-- Click the diagnostic, compare the supplied proposition with the target,
-- then replace the final line with exact h.symm. The error should clear.
example (a b : Nat) (h : a = b) : b = a := by
  exact h

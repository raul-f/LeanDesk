-- 17 · Intentional warning
-- A closed goal can still depend on a placeholder. Inspect the axiom report.
-- Replace the placeholder tactic with exact h.symm and compare the report.
theorem deskMirror (a b : Nat) (h : a = b) : b = a := by
  sorry

#print axioms deskMirror

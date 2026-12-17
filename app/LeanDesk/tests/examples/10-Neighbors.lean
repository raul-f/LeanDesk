-- 10 · Adjacent proofs and blank space
-- Move between the proofs and the blank line. Trace must not combine the two.
-- The first proof has two rows and the second has three.
example (a b : Nat) (h : a = b) : b = a := by
  exact h.symm

example (a b c : Nat) (h : a = b) (k : b = c) : a = c := by
  rw [h]
  exact k

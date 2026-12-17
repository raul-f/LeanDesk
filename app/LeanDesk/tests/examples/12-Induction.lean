-- 12 · Induction and named cases
-- After induction, inspect the zero and successor cases in Goal.
-- Move inside the successor branch and look for the induction hypothesis ih.
example (n : Nat) : 0 + n = n := by
  induction n
  case zero => rfl
  case succ m ih =>
    rw [Nat.add_succ, ih]

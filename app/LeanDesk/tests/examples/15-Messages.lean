-- 15 · Information messages and an axiom audit
-- Inspect the type, the evaluated list, and the theorem's axiom report.
-- Click a message's line number and check where the cursor lands.
theorem deskDiagonal (n : Nat) : (n, n).1 = n := by
  rfl

#check deskDiagonal
#eval [1, 2, 3, 4].map (fun n => n * n)
#print axioms deskDiagonal

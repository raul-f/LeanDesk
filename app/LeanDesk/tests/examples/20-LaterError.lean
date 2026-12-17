-- 20 · A valid proof followed by an intentional error
-- Check the first proof's final state and the file's error count together.
-- Replace missingLength with List.length. The first proof should stay intact.
example {X : Type} (xs : List X) : ([] ++ xs) = xs := by
  rfl

def deskLength (xs : List Nat) : Nat := missingLength xs

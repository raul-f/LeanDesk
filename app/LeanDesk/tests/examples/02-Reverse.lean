-- 02 · Reverse rewriting and edit invalidation
-- After the first rewrite, the left side should be f (g a).
-- Remove ← from the rewrite. Expect an error, then undo.
example {X Y Z : Type} (g : X → Y) (f : Y → Z) (a : X) (b : Y) (c : Z)
    (h : g a = b) (k : f (g a) = c) : f b = c := by
  rw [← h]
  exact k

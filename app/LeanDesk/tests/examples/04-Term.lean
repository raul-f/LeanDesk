-- 04 · Term proof
-- Move into the lambda expression. Expect no tactic state and no proof steps.
-- The absence of a tactic state is different from finishing a tactic proof.
example {X Y Z : Type} (f : X → Y) (g : Y → Z) : X → Z :=
  fun x => g (f x)

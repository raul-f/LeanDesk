-- Equality under composition
theorem map_chain {X Y Z : Type}
    (f : X → Y) (g : Y → Z)
    (a b c : X)
    (h₁ : a = b) (h₂ : b = c) :
    g (f a) = g (f c) := by
  rw [h₁]
  rw [h₂]

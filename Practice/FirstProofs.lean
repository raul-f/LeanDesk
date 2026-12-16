-- A. A map with a left inverse is injective. Replace only the first sorry.
theorem cancelLeft {X Y : Type} (f : X → Y) (g : Y → X)
    (h : ∀ x, g (f x) = x) (x y : X) (e : f x = f y) : x = y := by
  sorry

-- B. A projection fixes every point in its image.
theorem fixedOnImage {X : Type} (p : X → X)
    (h : ∀ x, p (p x) = p x) (x y : X) (e : p x = y) : p y = y := by
  sorry

-- C. Stretch. Why does injectivity force a projection to be the identity?
theorem rigidProjection {X : Type} (p : X → X)
    (h : ∀ x, p (p x) = p x)
    (inj : ∀ a b, p a = p b → a = b) (x : X) : p x = x := by
  sorry

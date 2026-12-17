theorem fixedOnImage {X : Type} (p : X → X)
    (h : ∀ x, p (p x) = p x) (x y : X) (e : p x = y) : p y = y := by
  rw [← e]
  rw [h]

theorem rigidProjection {X : Type} (p : X → X)
    (h₁ : ∀ x, p (p x) = p x)
    (inj : ∀ a b, p a = p b → a = b) (x : X) : p x = x := by
    apply inj
    rw [h₁]
    
  

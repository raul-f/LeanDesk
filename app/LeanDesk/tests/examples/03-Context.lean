-- 03 · A growing context
-- Expand Hypotheses & variables. After the introduction, hx should appear.
-- After apply, only the premise Q x remains to prove. Compare Plain text.
example {X : Type} (P Q R : X → Prop)
    (u : ∀ x, P x → Q x) (v : ∀ x, Q x → R x) :
    ∀ x, P x → R x := by
  intro x hx
  apply v
  exact u x hx

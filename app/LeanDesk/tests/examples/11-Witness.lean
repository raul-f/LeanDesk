-- 11 · Unicode and an existential witness
-- After refine, check that the witness x₀ occurs in the remaining goal.
-- Toggle Plain text and copy the context for ChatGPT. Check α, ∃, → and x₀.
example {α : Type} (P : α → Prop) (x₀ : α) : P x₀ → ∃ x, P x := by
  intro hx
  refine ⟨x₀, ?_⟩
  exact hx

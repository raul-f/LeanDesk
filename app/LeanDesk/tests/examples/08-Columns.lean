-- 08 · Multiple tactics on one line and a supplementary Unicode character
-- Click the four Trace rows in order. The cursor should move along the same line.
-- Compare the editor and Infoview columns once each request finishes.
example /- 𝕏 -/ (p : Prop) (h : p) : p ∧ p := by constructor; exact h; exact h

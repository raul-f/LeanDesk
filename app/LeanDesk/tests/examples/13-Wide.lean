-- 13 · Long lines and large contexts
-- Narrow the window, switch themes, and compare formatted and plain views.
-- Check the ends of both expressions and expand or collapse the hypotheses.
example {Space : Type} (projection transport reflection rotation : Space → Space)
    (initialPoint intermediatePoint finalPoint : Space)
    (first : initialPoint = intermediatePoint) (second : intermediatePoint = finalPoint) :
    projection (transport (reflection (rotation initialPoint))) = projection (transport (reflection (rotation finalPoint))) := by
  rw [first]
  rw [second]

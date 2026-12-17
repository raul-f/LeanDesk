-- 01 · Goal versus Trace
-- Stop after each rewrite. First only the x-coordinate changes.
-- In Trace, click back to the first row. Check the cursor and the goal together.
example {X Y : Type} (x x' : X) (y y' : Y)
    (hx : x = x') (hy : y = y') : (x, y) = (x', y') := by
  rw [hx]
  rw [hy]

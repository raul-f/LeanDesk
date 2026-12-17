-- 06 · A proof inside another proof
-- Click after the inner exact and then after the outer exact.
-- The inner Trace has two rows. The outer Trace has three, including have.
example {X : Type} (f : X → X) (a b : X) (h : a = b) :
    f (f a) = f (f b) := by
  have h' : f a = f b := by
    exact congrArg f h
  exact congrArg f h'

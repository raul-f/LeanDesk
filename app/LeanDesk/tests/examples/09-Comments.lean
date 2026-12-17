-- 09 · False proof boundaries
-- Search for "constructor" with Ctrl+F. The string and comment are ordinary text.
-- Trace should show only the real proof and its single tactic.
def deskCaption : String := "by constructor; exact fake"
example (n : Nat) : n = n := by
  /- by constructor
     /- exact ghost -/
     exact shadow -/
  rfl

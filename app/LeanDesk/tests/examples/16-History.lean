-- 16 · Autosave, checkpoints and restoration
-- Change the bottom-right entry from 4 to 7, then 9, then 12.
-- Press Ctrl+S immediately after each edit and wait for Saved. Expect 5, 8, 10, 13 in sequence.
-- Open History, choose All saves, restore the version that gave 8, then reload.
def deskTrace₂ (a : (Nat × Nat) × (Nat × Nat)) : Nat :=
  a.1.1 + a.2.2

#eval deskTrace₂ ((1, 2), (3, 4))

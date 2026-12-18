import Lean.Elab.Import
import Lean.Parser
import Lean.Data.Lsp.Utf16

/- A syntax-only index for the Infoview. Parse the supplied text without elaborating
   the worksheet or executing its commands. The language server supplies every goal. -/
open Lean Parser

private def step? (fm : FileMap) (s : Syntax) : Option Json := do
  let r ← fm.lspRangeOfStx? s
  return toJson r

private partial def collect (fm : FileMap) (cmd : Lsp.Range) (s : Syntax)
    (out : Array Json) : Array Json := Id.run do
  let mut out := out
  if s.isOfKind ``Lean.Parser.Term.byTactic || s.isOfKind ``Lean.Parser.Term.byTactic' then
    if let some first := step? fm s[0] then
      let seq := s[1][0]
      let list := if seq.isOfKind ``Lean.Parser.Tactic.tacticSeqBracketed then seq[1] else seq[0]
      let mut steps := #[first]
      for i in [:list.getNumArgs] do
        if i % 2 == 0 then
          if let some r := step? fm list[i] then
            steps := steps.push r
      out := out.push (Json.mkObj [("command", toJson cmd), ("steps", toJson steps)])
  for child in s.getArgs do
    out := collect fm cmd child out
  return out

private def indexText (env : Environment) (src : String) : IO Json := do
  let ic := mkInputContext src "Practice/Workspace.lean"
  let (_, start, msgs) ← parseHeader ic
  let mut state := start
  let mut messages := msgs
  let mut blocks := #[]
  repeat
    let (cmd, next, ms) := parseCommand ic { env, options := {} } state messages
    if isTerminalCommand cmd then break
    if let some r := ic.fileMap.lspRangeOfStx? cmd then
      blocks := collect ic.fileMap r cmd blocks
    if next.pos <= state.pos then break
    state := next
    messages := ms
  return toJson blocks

unsafe def main (args : List String) : IO Unit := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let project := args.contains "project"
  let mut cached : Option Environment ← if project then pure none else do
    pure (some (← importModules #[{module := `Init}] {} (loadExts := true)))
  let mut signature := ""
  let stdin ← IO.getStdin
  let stdout ← IO.getStdout
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    try
      let .ok (.str text) := Json.parse line | throw (IO.userError "Invalid input")
      if text.isEmpty then
        stdout.putStrLn "[]"
      else
        let (header, _, _) ← parseHeader (mkInputContext text "Practice/Workspace.lean")
        let spec := Lean.Elab.HeaderSyntax.toModuleHeader header
        let key := (toJson spec).compress
        -- Initializers and syntax extensions are process-global. Never load
        -- two different sets of imports in a single parser process.
        if project && cached.isSome && key != signature then
          stdout.putStrLn "\"restart\""
          stdout.flush
          continue
        let env ← match cached with
          | some env => pure env
          | none => do
            importModules spec.imports {} (loadExts := true)
              (level := if spec.isModule then .server else .private)
        signature := key
        cached := some env
        stdout.putStrLn (← indexText env text).compress
    catch e =>
      IO.eprintln (toString e)
      stdout.putStrLn "null"
    stdout.flush

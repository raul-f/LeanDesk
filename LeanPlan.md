# Learning Lean · A first year of formal mathematics

**Raul Figueiredo de Oliveira** · Personal curriculum · First edition, revised 16 December 2026

[Open the first three problems in Lean](https://live.lean-lang.org/#codez=LTAEEEDoNBbBDADqA7gSwC4AtT1AGwFMAzDUNAOwDdCAnAZ0PPvIoCtCBjDNG6AJUKJ88TkwD2FfAE9Q2JsTQMy9cbVrTIAKHlrCsUJ3gUx%2BADIkyAbwAaoAJqgAXKAAq0xIQC%2BoABTFnUDtAJMIHAEo%2FAHNAx1CbMK1QJL8cF0AAIlAADwAaUGj%2FLIiAXkK%2FTNBZF3i%2FJhcA8pKA6QiXBornEoAjaUTQVXUerRBQACFocFBEWnEObjRJUEVMwhZCGg1J8UoySnIMFjQESMJtXVp9RbRlgBMAeQoASSOmW0D3Tx9fZCrQOITklKBDI5SZ%2BZCZYqgiFldpVCK%2BWpQ0AlZqBZCyFEdUDdXr9DRaIZgADC0AAyhhzhhOFhoAB1LCya7iFasWY8KiYWTENRiXCTaZs%2BYUOTibFMeTka6ECg8DDSAD8OiwhD0BloaEiaGuAAUBVweAtXi53t4wYEQkF%2FslfKlQMDcsgvqUSuCrUlfJQ2EC%2BZ0HXyXdjfv7sfDynC0VlkZGnF0ekk8dIgA)

Start with A. Given maps $f:X\to Y$ and $g:Y\to X$ satisfying $g(f(x))=x$ for every $x$, prove that $f$ is injective. Write the chain of equalities you would accept on paper. Your first lesson is to make Lean follow that chain.

## 1 · Student profile

| Student background                                                                                                                                                                                                             | Teaching decision                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Graduate mathematics, first contact with proof assistants. Familiar with recursion and object-oriented programming in Python and JavaScript. Static typing is rusty.                                                           | Start with real proof obligations. Introduce the type system where it affects a proof. Give short programming exercises in context. |
| Most interested in operators, analysis, topology and geometry, with longer-term interests in spectral geometry and PDEs.                                                                                                       | Return to projections at several levels of abstraction. Use elementary arithmetic and logic when they isolate a useful technique.   |
| Wants to try first, write code quickly and see objective feedback. Excessive repetition is demotivating.                                                                                                                       | Present one challenge at a time. If a first solution is convincing, test transfer or move on. Avoid quotas.                         |
| Welcomes challenge and persists through difficulty. Stalling and long interruptions can disrupt momentum.                                                                                                                      | Protect genuinely new attempts. Provide direct syntax help and a clear next step to resume.                                         |
| Comfortable with Git and VS Code. Comfortable working with the shell but doesn't remember many commands. Planning can displace studying.                                                                                       | Give exact shell commands when needed. Keep one short progress record and start with a proof.                                       |
| Wants expert competence, including automation. Has a basic interest in deeper logic and programming that he'd like to explore eventually, but doesn't have enough experience to decide if he would actually enjoy learning it. | Sample both early. Review the depth of study after Module 2.                                                                        |

**First-year minimum.** Independently formalize unfamiliar exercises from a textbook and complete one result from your own work. “Your own” means an argument you developed. Mathematical novelty is a separate question. Preserve a record of any assistance so the scope of your achievement is clear.

**Aspirational outcomes.** A substantial advanced theorem, regular use in research, a well-founded Mathlib contribution, reliable auditing of AI-generated mathematics, a useful tool, or deeper foundations. Regular use in research is the most important of these. Choose one other main extension once the core work is secure. Expert proficiency is a longer-term direction.

## 2 · First session and first week

**First session, 90–120 minutes.** Use the linked worksheet or paste `Practice/FirstProofs.lean` into the [Lean Playground](https://live.lean-lang.org/). No Mathlib import is needed. Each `sorry` is a temporary hole. Each unfinished theorem will produce a warning.

1. **0–10 minutes.** Write A informally. Click after `by`. Everything above `⊢` is available. The expression following it is the goal. Identify the mathematical meaning of `h` and `e`.
2. **10–40 minutes.** Replace the first `sorry` with a proof, keeping indentation. For a syntax example, if `k : u = v`, then `rw [k]` rewrites occurrences of `u` to `v` in the goal and `rw [← k]` goes the other way. After each edit, predict the next goal and check it. Lean can close a reflexive equality automatically. If stuck, share the current goal and your intended paper step.
3. **40–65 minutes.** Attempt B independently. Here a projection means any idempotent self-map. Explain which equality you used and why its orientation matters. Success means no errors or placeholder warning for the theorem you finished.
4. **65–90 minutes.** Take a short break. If B was straightforward, try C. Otherwise diagnose the single step in B that still feels opaque. Save the file locally and leave a next action, even if a proof is unfinished.
5. **Optional 30 minutes.** Pick one payoff. Explain precisely how C uses injectivity, generalize A to a statement with `Function.Injective`, or set up the local editor. Do not do extra variations just to fill time.

The first edition records that reference solutions to A–C were checked in the Lean 4.37.0 Playground and reported no axiom dependencies. The worksheet deliberately omits those solutions. Check your own proofs in the environment you use.

**Next five sessions.** This is an ordered menu. Combine tasks if the evidence supports it. A single challenging task may span several sessions.

| Session | Main question                                                    | New tool when needed                                                             | Observable outcome                                                                                              |
| ------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 2       | If the composite is surjective, which factor must be surjective? | Introduce variables and unpack an existential witness.                           | State and prove the valid implication. Give a counterexample to the other one on paper.                         |
| 3       | How can Lean tell that two functions are equal?                  | Lambda expressions, composition, definitional equality, function extensionality. | Define a composite with a lambda expression. Derive a function equality from a pointwise identity.              |
| 4       | When does taking an image preserve intersections?                | Set membership, both inclusions, witnesses.                                      | Prove the easy inclusion, then prove the other under injectivity.                                               |
| 5       | Can a correct Lean proof certify the wrong claim?                | Compare quantifiers and hypotheses. Read a short unfamiliar proof.               | Catch and repair a weakened version of Session 4.                                                               |
| 6       | What can you now prove without the tutor?                        | Announced retrieval, then an open-library assignment.                            | Reproduce one core move from memory. Independently formalize a new claim involving preimages or a left inverse. |

Before the first set exercise, set up a local Mathlib project. If setup takes over the lesson, return to the Playground and handle installation separately.

## 3 · Curriculum and milestones

The following **400 hours** are a planning budget based on 40 active weeks at 10 hours. They include practice, assessment and review. If the year provides 600 hours, spend the extra time first on unfinished milestones, then on a chosen extension. Reassess estimates after about 20 hours and again after the first substantial project.

| Module                            | Hours | Learn through                                                                                                                              | Evidence for moving on                                                                                                                                                                                               |
| --------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Proof states and functions    |    20 | Equality, functions and their types, application, binders, hypotheses, propositions as types, term and tactic proofs.                      | Independently prove a new claim about maps and explain the goal after a chosen line.                                                                                                                                 |
| 2 · Statements and library search |    35 | Sets, images, quantifiers, negation, extensionality, rewriting, `calc`, `simp`, lemma discovery, implicit arguments.                       | Translate an unseen textbook paragraph, identify a missing hypothesis in a variant and find a supporting lemma independently.                                                                                        |
| 3 · Programming for proofs        |    35 | Inductive types, pattern matching, recursion, termination, higher-order functions and induction. Implement iteration as a first algorithm. | Show that every positive iterate of an idempotent map equals the map. Explain the zero case and compare with library notation.                                                                                       |
| 4 · Linear algebra                |    55 | Structures, type classes, coercions, linear maps, kernels, ranges and submodules.                                                          | For an idempotent linear endomorphism, prove the space is the direct sum of kernel and range. Exhibit the decomposition and prove uniqueness before using an abstract library theorem.                               |
| 5 · Analysis and topology         |    65 | Sequences, metric estimates, filters, continuity, compactness, closed sets and subtypes.                                                   | Prove a limit result from estimates, then by a library lemma. Show a continuous injection from a compact space to a Hausdorff space gives a homeomorphism onto its range. Identify exactly where compactness enters. |
| 6 · Functional analysis           |    55 | Normed spaces, continuous linear maps, closed subspaces and inner products.                                                                | Show the range of a bounded projection on a normed space is closed. Determine which assumptions would be needed to call it an orthogonal projection.                                                                 |
| 7 · Independent textbook work     |    45 | Select work in differential calculus, measure theory or advanced linear analysis. Read external Lean code and audit a generated candidate. | Submit two unfamiliar textbook exercises in different settings, one multi-lemma. Explain the use of assumptions and repair a misleading formal statement.                                                            |
| 8 · A result of your own          |    90 | Formal specification, dependency search, auxiliary lemmas, integration, reproducible build and audit.                                      | Deliver one scoped theorem with its informal argument, a checked proof, an assumption audit and a short account of what was assisted.                                                                                |

**Assessment policy.** The milestones describe how to demonstrate readiness for the next module. The hours are estimates. If your early work demonstrates the relevant skills, attempt the milestone immediately. If you can solve an exercise only after hints, keep the guided result and use a different problem to assess independence. When a gap appears, isolate it and retry before adding an entire remedial unit.

**Programming and foundations.** In Modules 1–2, write small definitions while solving mathematical problems. For instance, define a function that takes a self-map and returns its double application. Inspect the proof term of a familiar theorem. At the end of Module 2, use these experiences to decide how far to pursue foundations and whether to adjust the provisional **35 hours for Module 3**. Consider what you can write independently, which concepts still get in the way and which questions you want to pursue.

In Module 3, build an iterator and explain why its recursive calls terminate. Prove the positive-iterate result in the table and test your explanation against the zero case. Introduce structures, type classes and polymorphism across Modules 3–4 as you move from self-maps to linear maps. Explore monads, metaprogramming and tactic development later when a concrete problem or sustained interest warrants it.

**Proof auditing.** From the first proof, compare the Lean statement with the intended claim and check your work in Lean. Use the full review in §7 for substantial submissions. Occasionally diagnose a deliberately flawed formalization, starting in Session 5. Sometimes the code will compile. Explain exactly what it establishes, locate the discrepancy and repair it. Choose further exercises when a new risk arises, with no fixed quota.

## 4 · How a week works

Use a queue of sessions that can move between days. Five two-hour sessions give a ten-hour week. Six sessions of 100 minutes work equally well. For extra time, add a longer project attempt, a foundations investigation or a code review. Never accumulate “missed lessons” as debt.

- **Three working sessions.** Start with a new problem. Introduce a concept once it solves an obstacle. Return immediately to the problem and let Lean report the result.
- **One independent session.** Work from an informal statement in VS Code. Use Lean, Mathlib and documentation. Ask for critique after submission. Occasionally reserve a short, announced segment for reconstructing a technique without references.
- **One integration session.** Advance a larger argument, diagnose a deliberately flawed proof or explain unfamiliar code. End with a short oral question or a quiz and one next step.

**Adjust the challenge.** If the mathematics and the implementation are both obvious, skip ahead. If only the syntax is new, ask for the spelling or a minimal unrelated example. If both the mathematical argument and the Lean representation are hard, first establish a smaller lemma or work out the paper proof. Continue a difficult attempt while it yields new information. If you repeat the same failed move without a new prediction, share the exact goal and ask for a single question.

**After an interruption.** Open the last theorem, read the next action and try to predict the goal. If it feels unfamiliar, reconstruct one analogous step with help. Resume the original attempt as soon as you can explain that step. A short session can end with a single checked lemma.

## 5 · Research throughout the year

Regular use of Lean in research is the main long-term application. Use your notes to supply exercises when the mathematics fits the current lesson. The research activities below count toward the existing module budgets. Adapt the examples to the work in your notes.

| Modules | Research activity                                                                                                                                                                             |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–2     | Pick a short claim from your notes. Identify the objects and quantifiers, write the Lean statement you can manage, then translate it back. Leave unfamiliar infrastructure for later.         |
| 3       | Look for a computational step in an argument, such as iterating a map. Define it and prove a property that the argument uses. Use the course iterator if no natural example arises.           |
| 4       | Try a small operator lemma. Shortlist two results of your own and test the hardest prerequisite of each. Count this exploratory work toward Module 8.                                         |
| 5–6     | Revisit the shortlist after Module 5. Check which topology and functional analysis results Mathlib supplies, compare their hypotheses with yours and try a missing intermediate step.         |
| 7       | Choose a research-relevant textbook exercise for independent work. Keep the two exercises in different settings.                                                                              |
| 8       | Complete one argument of your own. Compare the paper and Lean statements, verify dependencies, build the proof and audit it. Identify one step worth repeating in your next research problem. |

### Example of how to evaluate a project

Use this curve problem to see how to assess feasibility. Include it on your Module 4 shortlist only if the argument is your own and you want to formalize it.

> Suppose a continuous injection $f$ from the real line into the plane agrees with $t ↦ (t,0)$ whenever $|t|>a$, for some positive $a$. Show that $f$ is a homeomorphism onto its image.

**Why this problem fits.** It extends the compact-domain exercise in Module 5. The domain is now noncompact, but the behavior at infinity gives you control. It tests faithful translation, topology and library navigation without requiring a formal theory of the Laplacian.

**Feasibility test.** First state the goal with the image as a subtype. Try the product of two real lines as the model of the plane, checking that only its topology matters here. Search for the theorem connecting a continuous injective proper map to an embedding, checking its hypotheses. As a fallback, prove continuity of the inverse using sequences. The critical mathematical step in either approach is to explain why parameters cannot escape to infinity while the image stays bounded.

**Scope decision.** If a library result nearly solves the problem, keep the reduction as a useful exercise and choose a more substantial personal argument. If infrastructure is the obstacle, choose a self-contained lemma you actually proved, state its narrower scope and preserve the full theorem as a later goal. A generic preparatory exercise alone does not fulfill the personal-result milestone. Avoid claiming originality without a separate investigation.

### Choosing an extension after the core work

Choose one area to pursue alongside research. For deeper analysis, formalize a textbook argument you can already prove on paper, such as an orthogonal decomposition result. For foundations, compare constructive and classical proofs and inspect their axiom dependencies. For automation, first identify a genuinely repeated task, then prototype a small tactic with both positive and negative examples. For Mathlib, search for duplicates and consult the contribution guide before preparing a focused change. Acceptance depends on external review.

## 6 · ChatGPT and your working files

**Working arrangement.** The local Git repository is the authoritative record of the course. Use this ChatGPT project for instruction and feedback. A private remote is optional for backup.

**What belongs where.** `LeanPlan.md` holds the profile, objectives, curriculum and teaching approach. `STATUS.md` holds the next action and skill evidence. `Practice/FirstProofs.lean` is the starting worksheet. Keep subsequent proofs in Lean source files. `TutorInstructions.txt` contains the course guidance to incorporate into the ChatGPT project instructions. Saving the file does not install those instructions or synchronize the project with Git.

**Conversations.** Start with the planning chat and one lesson chat. Keep ordinary exercises and debugging in the lesson. Open assessment and research chats as needed.

| Chat                     | Lifetime                                                                                       | Example opening message                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00 — Planning & Review   | Keep this chat for planning and review.                                                        | “Compare the latest evidence to the plan. Identify one adjustment worth making and explain the trade-off.”                                                  |
| 01 — Lessons · Module I  | One coherent group of problems. Rotate at a milestone or when old attempts become distracting. | “Start Module 1 with Problem A in `Practice/FirstProofs.lean`. Give me the statement and success condition, then wait for my attempt.”                      |
| Assessment · named skill | Fresh conversation for a substantial assessment.                                               | “Give me one new problem testing this skill. Specify allowed resources. Withhold feedback until I submit my attempt, then check fidelity and independence.” |
| Research · named theorem | One per substantial formalization.                                                             | “Compare the paper statement and Lean signature. Identify any mismatch and the riskiest dependency. Leave the proof to me for now.”                         |

Name later lesson chats for the current module or topic. A long setup issue or theoretical tangent can have its own temporary chat. Bring back only the resolution that affects the next step.

**Continuity.** When starting a chat, share the “Resume here” block from `STATUS.md`, the relevant skill rows and the statement or file needed for the task. Update `STATUS.md` in the current lesson or during an explicit review. Assessment and research chats report evidence for that update.

**Independent work.** Treat material discussed in earlier chats as potentially familiar. For an independent assessment, obtain the problem statement, solve locally with the allowed tools, and return afterward for grading. If prior exposure compromises a question, replace it. Never use a chat boundary as proof of independence.

## 7 · Setup, evidence and references

**After the first proof.** Use the [official VS Code setup](https://lean-lang.org/install/) and [Mathlib project guide](https://leanprover-community.github.io/install/project.html) to create one project with Mathlib. Copy the contents of this starter folder into its root, preserving completed edits. Open the project root. Keep the generated toolchain, Lake configuration, dependency manifest, course files and sources under version control. Exclude local build caches. Keep unfinished practice separate from the final theorem modules.

**Checking a file.** From the project root, run `lake env lean Practice/FirstProofs.lean` to check the worksheet directly. For a final project, import all intended final modules into the library's root module and run `lake build`. A successful build can coexist with placeholder warnings, and a file outside the build targets can be missed.

**Audit substantial submissions, especially AI-generated work.** Check mathematical fidelity, technical validity and the role of the proof in the argument.

1. Translate the Lean statement back into mathematics before reading its proof. Inspect domains, quantifiers, hypotheses, coercions and degenerate cases.
2. Verify the exact source in the intended environment. Reject placeholders in the claimed result and its dependencies. Use `#print axioms theoremName` to inspect unexpected assumptions, including `sorryAx`. Standard classical axioms can be legitimate. Explain which ones are acceptable for the task.
3. Look for hidden shortcuts. Did the proof assume a stronger premise, import the target result itself or discharge a different problem? Reusing a library theorem can be ideal in research and defeat the point of a particular exercise.
4. Explain one essential step and handle a changed hypothesis or an unfamiliar example. Distinguish your own contribution from hints and generated code.

**Use references at the point of need.** Keep [Mathematics in Lean](https://leanprover-community.github.io/mathematics_in_lean/) open for Chapters 2–4 in the first two modules, §§5.2 and 5.4 for induction, Chapters 7–8 and 10 for algebra, and Chapters 11–13 selectively for analysis. Match example code to the project's installed version.

- [Theorem Proving in Lean 4](https://lean-lang.org/theorem_proving_in_lean4/) covers proof terms and tactics in Chapters 2–5, structures and type classes in 9–10, and foundational dependencies in 12.
- [Functional Programming in Lean](https://lean-lang.org/functional_programming_in_lean/) supports the iterator exercise and later programming investigations. Start with Chapter 1 and consult Chapter 3 on overloading.
- [Mathlib documentation](https://leanprover-community.github.io/mathlib4_docs/) and [theorem search strategies](https://leanprover-community.github.io/blog/posts/searching-for-theorems-in-mathlib/) support independent library work. Inspect actual types locally with `#check`.
- [Mathlib contribution guide](https://mathlib.org/contribute/index.html) and [Lean learning resources](https://lean-lang.org/learn/) support the longer-term extensions.
- [OpenAI's project documentation](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) covers project instructions and memory settings.

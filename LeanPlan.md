# Learning Lean · A first year of formal mathematics

**Raul Figueiredo de Oliveira** · Personal curriculum · First edition, 16 December 2026

[Open the first three problems in Lean](https://live.lean-lang.org/#codez=LTAEEEDoNBbBDADqA7gSwC4AtT1AGwFMAzDUNAOwDdCAnAZ0PPvIoCtCBjDNG6AJUKJ88TkwD2FfAE9Q2JsTQMy9cbVrTIAKHlrCsUJ3gUx%2BADIkyAbwAaoAJqgAXKAAq0xIQC%2BoABTFnUDtAJMIHAEo%2FAHNAx1CbMK1QJL8cF0AAIlAADwAaUGj%2FLIiAXkK%2FTNBZF3i%2FJhcA8pKA6QiXBornEoAjaUTQVXUerRBQACFocFBEWnEObjRJUEVMwhZCGg1J8UoySnIMFjQESMJtXVp9RbRlgBMAeQoASSOmW0D3Tx9fZCrQOITklKBDI5SZ%2BZCZYqgiFldpVCK%2BWpQ0AlZqBZCyFEdUDdXr9DRaIZgADC0AAyhhzhhOFhoAB1LCya7iFasWY8KiYWTENRiXCTaZs%2BYUOTibFMeTka6ECg8DDSAD8OiwhD0BloaEiaGuAAUBVweAtXi53t4wYEQkF%2FslfKlQMDcsgvqUSuCrUlfJQ2EC%2BZ0HXyXdjfv7sfDynC0VlkZGnF0ekk8dIgA)

Start with A. Given maps $f:X\to Y$ and $g:Y\to X$ satisfying $g(f(x))=x$ for every $x$, prove that $f$ is injective. Write the chain of equalities you would accept on paper. Your first lesson is to make Lean follow that chain.

## 1 · Student profile for review

| From the interview | Teaching decision |
|---|---|
| Graduate mathematics, first contact with proof assistants. Familiar with recursion and object-oriented programming in Python and JavaScript. Static typing is rusty. | Start with real proof obligations. Introduce the type system where it affects a proof. Give short programming exercises in context. |
| Most interested in operators, analysis, topology and geometry, with longer-term interests in spectral geometry and PDEs. | Return to projections at several levels of abstraction. Use elementary arithmetic and logic when they isolate a useful technique. |
| Wants to try first, write code quickly and see objective feedback. Repetition is demotivating. | Present one challenge at a time. If a first solution is convincing, test transfer or move on. Avoid quotas. |
| Welcomes challenge and persists through difficulty. Stalling and long interruptions can disrupt momentum. | Protect genuinely new attempts. Provide direct syntax help and a clear next step to resume. |
| Comfortable with Git, the shell and VS Code. Planning can displace studying. | Use one repository and one short editable record. Start solving problems before organizing files. |
| Wants expert competence, including automation. Interest in deeper logic and programming is still developing. | Sample both early. Revisit the decision after concrete experience. |

**First-year minimum to aim for.** Independently formalize unfamiliar exercises from a textbook and complete one result from your own work. “Your own” means an argument you developed. Mathematical novelty is a separate question. Preserve a record of any assistance so the scope of your achievement is clear.

**Stretch outcomes.** A substantial advanced theorem, regular use in research, a well-founded Mathlib contribution, reliable auditing of AI-generated mathematics, a useful tool, or deeper foundations. Choose one main extension once the core work is secure. Expert proficiency is a longer-term direction.

## 2 · First session and first week

**First session, 90–120 minutes.** Use the linked worksheet or paste `Practice/FirstProofs.lean` into the [Lean Playground](https://live.lean-lang.org/). No Mathlib import is needed. Each `sorry` is a temporary hole. Each unfinished theorem will produce a warning.

1. **0–10 minutes.** Write A informally. Click after `by`. Everything above `⊢` is available. The expression following it is the goal. Identify the mathematical meaning of `h` and `e`.
2. **10–40 minutes.** Replace the first `sorry` with a proof, keeping indentation. For a syntax example, if `k : u = v`, then `rw [k]` rewrites occurrences of `u` to `v` in the goal and `rw [← k]` goes the other way. After each edit, predict the next goal and check it. Lean can close a reflexive equality automatically. If stuck, share the current goal and your intended paper step.
3. **40–65 minutes.** Attempt B independently. Here a projection means any idempotent self-map. Explain which equality you used and why its orientation matters. Success means no errors or placeholder warning for the theorem you finished.
4. **65–90 minutes.** Take a short break. If B was straightforward, try C. Otherwise diagnose the single step in B that still feels opaque. Save the file locally and leave a next action, even if a proof is unfinished.
5. **Optional 30 minutes.** Pick one payoff. Explain precisely how C uses injectivity, generalize A to a statement with `Function.Injective`, or set up the local editor. Do not do extra variations just to fill time.

I verified complete solutions to all three statements in the Lean 4.37.0 Playground. Each reported no axiom dependencies. The distributed worksheet deliberately omits solutions. A warning-free reference proof establishes that the task is feasible. Your own file still needs checking.

**Next five sessions.** This is an ordered menu. Combine tasks if the evidence supports it. A single challenging task may span several sessions.

| Session | Main question | New tool when needed | Observable outcome |
|---|---|---|---|
| 2 | If the composite is surjective, which factor must be surjective? | Introduce variables and unpack an existential witness. | State and prove the valid implication. Give a counterexample to the other one on paper. |
| 3 | How can Lean tell that two functions are equal? | Function extensionality, composition, definitional equality. | Derive a function equality from a pointwise identity. |
| 4 | When does taking an image preserve intersections? | Set membership, both inclusions, witnesses. | Prove the easy inclusion, then prove the other under injectivity. |
| 5 | Can a correct Lean proof certify the wrong claim? | Compare quantifiers and hypotheses. Read a short unfamiliar proof. | Catch and repair a weakened version of Session 4. |
| 6 | What can you now prove without the tutor? | Announced retrieval, then an open-library assignment. | Reproduce one core move from memory. Independently formalize a new claim involving preimages or a left inverse. |

Before the first set exercise, set up a local Mathlib project. If setup takes over the lesson, return to the Playground and handle installation separately.

## 3 · Curriculum and milestones

The following **400 hours** are a planning budget based on 40 active weeks at 10 hours. They include practice, assessment and review. If the year provides 600 hours, spend the extra time first on unfinished milestones, then on a chosen extension. Reassess estimates after about 20 hours and again after the first substantial project.

| Module | Hours | Learn through | Evidence for moving on |
|---|---:|---|---|
| 1 · Proof states and functions | 20 | Equality, application, hypotheses, binders, propositions as types, term and tactic proofs. | Independently prove a new claim about maps and explain the goal after a chosen line. |
| 2 · Statements and library search | 35 | Sets, images, quantifiers, negation, extensionality, rewriting, `calc`, `simp`, lemma discovery, implicit arguments. | Translate an unseen textbook paragraph, identify a missing hypothesis in a variant and find a supporting lemma independently. |
| 3 · Programming for proofs | 35 | Define an iterator for a self-map, pattern match on naturals, use higher-order functions, reason by induction. | Show that every positive iterate of an idempotent map equals the map. Explain the zero case and compare with library notation. |
| 4 · Linear algebra | 55 | Structures, type classes, coercions, linear maps, kernels, ranges and submodules. | For an idempotent linear endomorphism, prove the space is the direct sum of kernel and range. Exhibit the decomposition and prove uniqueness before using an abstract library theorem. |
| 5 · Analysis and topology | 65 | Sequences, metric estimates, filters, continuity, compactness, closed sets and subtypes. | Prove a limit result from estimates, then by a library lemma. Show a continuous injection from a compact space to a Hausdorff space gives a homeomorphism onto its range. Identify exactly where compactness enters. |
| 6 · Functional analysis | 55 | Normed spaces, continuous linear maps, closed subspaces and inner products. | Show the range of a bounded projection on a normed space is closed. Determine which assumptions would be needed to call it an orthogonal projection. |
| 7 · Independent textbook work | 45 | Select work in differential calculus, measure theory or advanced linear analysis. Read external Lean code and audit a generated candidate. | Submit two unfamiliar textbook exercises in different settings, one multi-lemma. Explain the use of assumptions and repair a misleading formal statement. |
| 8 · A result of your own | 90 | Formal specification, dependency search, auxiliary lemmas, integration, reproducible build and audit. | Deliver one scoped theorem with its informal argument, a checked proof, an assumption audit and a short account of what was assisted. |

**Assessment policy.** The milestones are proposed evidence, not mandatory waiting periods. Strong early performance lets you attempt the milestone immediately. If you can solve an exercise only after hints, keep the guided result and use a different problem to assess independence. When a gap appears, isolate it and retry before adding an entire remedial unit.

**Two early decisions.** During Module 2, inspect the proof term of a familiar theorem and implement a tiny higher-order function. Decide whether a deeper investigation of either was rewarding. During Module 4, shortlist two results of your own and test the hardest prerequisite of each. Charge that scouting time to Module 8. Revisit the shortlist after Module 5.

## 4 · How a week works

Use a queue of sessions that can move between days. Five two-hour sessions give a ten-hour week. Six sessions of 100 minutes work equally well. For extra time, add a longer project attempt, a foundations investigation or a code review. Never accumulate “missed lessons” as debt.

- **Three working sessions.** Start with a new problem. Introduce a concept once it solves an obstacle. Return immediately to the problem and let Lean report the result.
- **One independent session.** Work from an informal statement in VS Code. Use Lean, Mathlib and documentation. Ask for critique after submission. Occasionally reserve a short, announced segment for reconstructing a technique without references.
- **One integration session.** Advance a larger argument, diagnose a deliberately flawed proof or explain unfamiliar code. End with a short oral question or a quiz and one next step.

**Adjust the challenge.** If the mathematics and the implementation are both obvious, skip ahead. If only the syntax is new, ask for the spelling or a minimal unrelated example. If both the mathematical argument and the Lean representation are hard, first establish a smaller lemma or work out the paper proof. Continue a difficult attempt while it yields new information. If you repeat the same failed move without a new prediction, share the exact goal and ask for a single question.

**After an interruption.** Open the last theorem, read the next action and try to predict the goal. If it feels unfamiliar, reconstruct one analogous step with help. Resume the original attempt as soon as you can explain that step. A short session can end with a single checked lemma.

## 5 · A first research project

A strong candidate from your earlier work is the following curve problem, provided it represents an argument you developed and want to formalize.

> Suppose a continuous injection $f$ from the real line into the plane agrees with $t ↦ (t,0)$ whenever $|t|>a$, for some positive $a$. Show that $f$ is a homeomorphism onto its image.

**Why this problem fits.** It extends the compact-domain exercise in Module 5. The domain is now noncompact, but the behavior at infinity gives you control. It tests faithful translation, topology and library navigation without requiring a formal theory of the Laplacian.

**Feasibility test.** First state the goal with the image as a subtype. Try the product of two real lines as the model of the plane, checking that only its topology matters here. Search for the theorem connecting a continuous injective proper map to an embedding, checking its hypotheses. As a fallback, prove continuity of the inverse using sequences. The critical mathematical step in either approach is to explain why parameters cannot escape to infinity while the image stays bounded.

**Scope decision.** If a library result nearly solves the problem, keep the reduction as a useful exercise and choose a more substantial personal argument. If infrastructure is the obstacle, choose a self-contained lemma you actually proved, state its narrower scope and preserve the full theorem as a later goal. A generic preparatory exercise alone does not fulfill the personal-result milestone. Avoid claiming originality without a separate investigation.

**Choose one extension when ready.** For deeper analysis, formalize a textbook argument you can already prove on paper, such as an orthogonal decomposition result. For research integration, formalize a recurring lemma from your current notes. For foundations, compare constructive and classical proofs and inspect their axiom dependencies. For automation, first identify a genuinely repeated task, then prototype a small tactic with both positive and negative examples. For Mathlib, search for duplicates and consult the contribution guide before preparing a focused change. Acceptance depends on external review.

## 6 · ChatGPT and your working files

**Recommendation.** Keep one local Git repository as the authoritative record. Use this ChatGPT project for instruction and feedback. A private remote is optional for backup. In a new chat, supply the current resume block, relevant skill rows, and only the pertinent statement or file. This avoids constant uploads and stale duplicates.

| Alternative | Advantage | Cost for this course |
|---|---|---|
| ChatGPT alone | Quick to start | Reproducing a local build and identifying the latest code revision take extra work. |
| Git alone | Each checked result can be tied to exact source and dependencies. | Tutor behavior has to be communicated again unless it is stored in project instructions. |
| Git plus this project | Reproducible mathematics and stable tutoring preferences. | One short handoff when switching chats. This is the recommended compromise. |
| Git plus a separate knowledge base | Useful for a large web of long-term mathematical notes. | Adds another place to maintain overlapping material. Defer until there is a real need. |

**What belongs where.** The course plan includes the profile and objectives. `STATUS.md` holds current progress and levels of individual skills. Lean files hold the actual work. `TutorInstructions.txt` is a proposed addition to the project's instructions, to be reconciled with any existing guidance. A saved copy here is not automatically installed or synchronized with Git.

**Conversation design.** Keep ordinary exercises and debugging together with the lesson. Begin with just this planning conversation and one lesson chat. Create other chats as they become useful.

| Chat | Lifetime | Suggested first message |
|---|---|---|
| Planning and review | Reuse this conversation while useful. | “Compare the latest evidence to the plan. Identify one adjustment worth making and explain the trade-off.” |
| Lesson · current topic | One coherent group of problems. Rotate at a milestone or when old attempts become distracting. | “Use the attached checkpoint. Give me only the next problem and its success condition. Wait for my attempt.” |
| Assessment · named skill | Fresh conversation for a substantial assessment. | “Give me one new problem testing this skill. Specify allowed resources. Withhold feedback until I submit my attempt, then check fidelity and independence.” |
| Research · named theorem | One per substantial formalization. | “Compare the paper statement and Lean signature. Identify any mismatch and the riskiest dependency. Leave the proof to me for now.” |

A long setup issue or theoretical tangent can get a temporary chat. Bring back only the resolution that affects the next step. Only the current lesson or an explicit review should consolidate changes into the working checkpoint. An assessment can report evidence without editing the record.

**Limits of separation.** Chats inside a project can reference one another. OpenAI documents that project-only memory also permits this and currently makes ChatGPT Work unavailable in that project. Keep the current Work setup for this plan. For an independent assessment, obtain the problem statement, solve locally with the allowed tools, and return afterward for grading. If prior exposure compromises a question, replace it. Never use a chat boundary as proof of independence.

## 7 · Setup, evidence and references

**After the first proof.** Use the [official VS Code setup](https://lean-lang.org/install/) and [Mathlib project guide](https://leanprover-community.github.io/install/project.html) to create one project with Mathlib. Copy the contents of this starter folder into its root, preserving completed edits. Open the project root. Keep the generated toolchain, Lake configuration, dependency manifest, course files and sources under version control. Exclude local build caches. Keep unfinished practice separate from the final theorem modules.

**Checking a file.** From the project root, run `lake env lean Practice/FirstProofs.lean` to check the worksheet directly. For a final project, import all intended final modules into the library's root module and run `lake build`. A successful build can coexist with placeholder warnings, and a file outside the build targets can be missed.

**For every substantial submission, especially AI-generated work, check four things.**

1. Translate the Lean statement back into mathematics before reading its proof. Inspect domains, quantifiers, hypotheses, coercions and degenerate cases.
2. Verify the exact source in the intended environment. Reject placeholders in the claimed result and its dependencies. Use `#print axioms theoremName` to inspect unexpected assumptions, including `sorryAx`. Standard classical axioms can be legitimate. Explain which ones are acceptable for the task.
3. Look for hidden shortcuts. Did the proof assume a stronger premise, import the target result itself or discharge a different problem? Reusing a library theorem can be ideal in research and defeat the point of a particular exercise.
4. Explain one essential step and handle a changed hypothesis or an unfamiliar example. Distinguish your own contribution from hints and generated code.

**Use references at the point of need.** Keep [Mathematics in Lean](https://leanprover-community.github.io/mathematics_in_lean/) open for Chapters 2–4 in the first two modules, §§5.2 and 5.4 for induction, Chapters 7–8 and 10 for algebra, and Chapters 11–13 selectively for analysis. Match example code to the project's installed version.

- [Theorem Proving in Lean 4](https://lean-lang.org/theorem_proving_in_lean4/) covers proof terms and tactics in Chapters 2–5, structures and type classes in 9–10, and foundational dependencies in 12.
- [Functional Programming in Lean](https://lean-lang.org/functional_programming_in_lean/) supports the iterator exercise and later programming investigations. Start with Chapter 1 and consult Chapter 3 on overloading.
- [Mathlib documentation](https://leanprover-community.github.io/mathlib4_docs/) and [theorem search strategies](https://leanprover-community.github.io/blog/posts/searching-for-theorems-in-mathlib/) support independent library work. Inspect actual types locally with `#check`.
- [Mathlib contribution guide](https://mathlib.org/contribute/index.html) and [Lean learning resources](https://lean-lang.org/learn/) support the longer-term extensions.
- [OpenAI's project documentation](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) explains project instructions and the memory trade-off behind this design.

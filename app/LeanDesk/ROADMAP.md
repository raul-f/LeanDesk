# LeanDesk · Product roadmap

LeanDesk supports learning Lean, exploring proofs and eventually formalizing arguments from mathematical research. Keep the unrestricted Playground available at every stage. Learning continues while the application evolves. See [release evidence](APP_STATUS.md), [decisions](DECISIONS.md) and [architecture](ARCHITECTURE.md).

## Stage I · Development environment

| Version | Milestone | State |
|---|---|---|
| 0.5 | Portability, native and Docker launchers, editor reliability | Complete |
| 0.6 | Lake, optional pinned Mathlib, dependency preparation and import-aware Trace | Complete at 0.6.1 |
| 0.7 | Playground, PostgreSQL, tabs, Folio, shared settings, recovery and portability | Stable at 0.7.0 |
| 0.8 | Authoring, navigation and mathematical exploration | Next. Scope to refine using real lessons |

### Why authoring comes first

Better editing and library discovery help every lesson immediately. A full curriculum needs sustained content development. Continue learning with ChatGPT and LeanDesk while collecting examples of where tools help or interrupt a proof. After 0.8, allow time for ordinary use before choosing the next large investment.

### 0.8 · Authoring and exploration

Two workflows should guide planning. First, find a relevant declaration, inspect its type, arguments, assumptions and documentation, and use it in a proof. Second, write a proof, locate the cause of a diagnostic and return to a working state without losing context. Evaluate a small number of real examples before fixing the feature list.

- Prioritize semantic completion, go to definition, useful diagnostics and declaration search in Lean and Mathlib. Distinguish declarations already available in the current environment from ones requiring additional imports.
- Consider semantic highlighting, reference navigation, richer hover, documentation previews, readable output for `#check` and `#print`, and targeted Goal and Trace improvements. Basic hover, Unicode abbreviations, preferences, Goal and Trace already exist.
- Keep inspection of dependencies and axioms distinct from a comprehensive audit. A proof can compile and still express a different claim. Defer advanced visualization until it answers a concrete mathematical question.

### 0.8 · Worksheet interactions requested for implementation

- Keep the global menu for actions affecting the whole Playground, such as the checking limit and access to Trash. Right-click a tab for actions on that worksheet, including rename, duplicate, pin, suspend checking, move and close. Target the clicked worksheet by identity, even when another worksheet is active. Preserve keyboard commands and provide a touch alternative.
- Allow drag-and-drop reordering. Pinned tabs come first. Reorder within each group only. Use explicit pin and unpin actions to change groups. Keep accessible move controls and persist the same order across restarts. Preserve selection, drafts and undo. These are planned changes to the existing 0.7 tab controls.

## Stage II · Mathematical learning and research

The original sequence below preserves the goals and their rationale. The version numbers after 0.8 are provisional. Projects may be more useful for research than a full interactive course. A small reading archive can deliver value much earlier than a full course. Review the order after actual use of 0.8.

| Original target | Capability | Proposed direction |
|---|---|---|
| 0.9 | Curriculum | Start with a navigable record of learning, scoped below |
| 0.10 | Projects and personal mathematical library | Organize sustained work and retrieve results across related tasks |
| 0.11 | Assessment and progression | Qualitative feedback, competencies, retrieval practice and progress |
| 0.12 | Mathematical notebooks | Exposition with Markdown, LaTeX and executable Lean |

### First Curriculum iteration

Build a browsable index following the learning plan. A reader opens a problem, reads the initial statement and follows an explanation interleaved with fixed, copyable Lean source blocks showing how the solution developed. Preserve instructive attempts, important corrections and alternative solutions. An unfinished intermediate step must remain recognizable as such. Avoid reconstructing unrecorded attempts. Leave exercise versus session as the smallest unit open.

For example, one entry could show the initial formulation, the point where an argument stalled, a revised proof and an explanation of the revision. Keep the code read-only. A reader can copy it into the Playground to experiment without changing the record. Defer live editing inside lessons, submission handling, automatic grading and tutor integration. Until the archive exists, conversations remain the exercise record. Playground history and backups have different purposes.

### Three workspaces and two related capabilities

1. **Playground** supports free experimentation and resuming work.
2. **Curriculum** organizes learning. Later it can offer formalization, proof completion, debugging and construction exercises. Support independent attempts, optional hints and progression without tutor approval. Preserve assistance, alternative proofs, verification evidence, mathematical fidelity and tutor feedback as separate information. Keep administrative work small.
3. **Projects** supports sustained mathematical work. Candidate needs include linked Lean files, reproducible builds, reusable lemmas, notes and references. A useful test is whether a short argument from research notes can become a checked result that can be rebuilt and reviewed later.

Mathlib provides public Lean declarations. A personal library would help find one's own definitions, proofs, techniques, annotations, examples and counterexamples. Consider an index across workspaces, retaining provenance and including only deliberately selected Playground material. Keep automatic organization separate from automatic collection.

Consider notebooks as a document type in Projects that Curriculum can also display. Revisit the placement of the library and notebooks after the first sustained projects. Avoid requiring a notebook engine for the first read-only archive.

## Stage III · Integration and maturity

| Provisional target | Direction |
|---|---|
| 0.13 | Optional contextual tutoring, exercise selection and feedback in a collapsible conversation, subject to privacy, feasibility and cost |
| 0.14+ | Consolidation, customization, performance, accessibility and portability |
| 1.0 | A reliable personal environment for learning, doing and explaining mathematics in Lean |

Keep the core learning experience useful without integrated AI. Teaching others, remote access, public distribution, hosting and collaboration remain future possibilities requiring separate design and approval.

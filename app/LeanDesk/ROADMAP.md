# LeanDesk · Product roadmap

The immediate goal is to learn and write Lean every day. The longer goal is to formalize substantial mathematics independently. Preserve an unrestricted Playground throughout development. Learning can continue alongside development.

| Milestone | Outcome | State |
|---|---|---|
| 0.5 · Portability and stabilization | Native and Docker launchers, worksheet reliability and editor refinements | Complete |
| 0.6 · Mathematical infrastructure | Optional pinned Mathlib, Lake integration and import-aware Trace | Complete at 0.6.1 |
| 0.7 · Workspace and persistence | PostgreSQL integration, multiple worksheets, lasting solutions and recovery with automatic organization | Approved next, design open |
| 0.8 · Development environment | Improve editor and Lean language tools before building the curriculum | Approved direction, feature list open |

## 0.7 · A solution worth keeping

Today the learner replaces one exercise with the next. Older revisions eventually disappear. A learner should be able to keep a proof, continue experimenting freely and retrieve the proof months later without naming directories or managing files.

**Proposed acceptance scenario for design review**

1. Start with an existing 0.6.1 worksheet, history and an unsaved browser draft. Acknowledge or recover that draft without silently replacing disk content.
2. Keep a first solution. Change or replace the working proof, then keep an alternative. Both remain available beyond normal checkpoint pruning.
3. Restart, locate the earlier proof with minimal effort, and reopen it without losing newer work. Export ordinary Lean source.
4. Repeat with an external edit and with a failed write. The app identifies which worksheet is affected and never reports an uncommitted write as saved. Demonstrate backup and recovery with disposable data.

**Open design choices** include how the learner marks work to keep, how names and search work, where text and metadata live, whether PostgreSQL is required at startup, native versus Compose provisioning, and how import, rollback and backup work. The scenario proposes behavior for review. It does not prescribe a schema or a release breakdown.

## 0.8 · Authoring and navigation

Use actual lesson friction to prioritize candidate features such as semantic completion, go to definition, library search and better presentation of `#check` and `#print`. Hover, Goal and Trace already exist. Preserve responsiveness and the single Folio visual language. Evaluate further proof exploration tools through concrete mathematical tasks.

## Later directions, unscheduled

- A curriculum organized by module, section and exercise, with recommended progression, optional material, repeat attempts, mathematical notes, reflections and retrieval practice. Build content incrementally from actual teaching needs.
- Separate Lean verification, fidelity to the intended mathematics, independence and tutor feedback. Support learning without an integrated tutor. Keep hints on demand.
- Mathematical notebooks combining prose, LaTeX and executable Lean. Consider deeper proof inspection and auditing as needs emerge.
- Explore optional tutoring integrations, settings, device-specific interactions and sharing after the personal application matures. Public source distribution and a hosted multi-user service are separate decisions.

Editor work precedes curriculum development because it helps every current lesson. The curriculum requires a substantial body of content, and ongoing lessons will inform its design.

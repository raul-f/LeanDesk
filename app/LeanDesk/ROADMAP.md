# LeanDesk · Product roadmap

The immediate goal is to learn and write Lean every day. The longer goal is to formalize substantial mathematics independently. Preserve an unrestricted Playground throughout development. Learning can continue alongside development.

| Milestone | Outcome | State |
|---|---|---|
| 0.5 · Portability and stabilization | Native and Docker launchers, worksheet reliability and editor refinements | Complete |
| 0.6 · Mathematical infrastructure | Optional pinned Mathlib, Lake integration and import-aware Trace | Complete at 0.6.1 |
| 0.7 · Workspace and persistence | Multiple worksheets, PostgreSQL, Folio settings, recovery and portability | Release candidate 1, pending acceptance |
| 0.8 · Development environment | Improve editor and Lean language tools before building the curriculum | Approved direction, feature list open |

## 0.7 · Workspace and persistence

Open a new worksheet, switch back to the first, and resume either after restart. Retain closed worksheets temporarily and offer portable archives. Start the database fresh. Permanent mathematical collections and learning records belong to later work.

See the [approved design](DESIGN-0.7.md) for increments and acceptance criteria. The [application status](APP_STATUS.md) identifies the current checkpoint.

## 0.8 · Authoring and navigation

Use actual lesson friction to prioritize candidate features such as semantic completion, go to definition, library search and better presentation of `#check` and `#print`. Hover, Goal and Trace already exist. Preserve responsiveness and the single Folio visual language. Evaluate further proof exploration tools through concrete mathematical tasks.

## Later directions, unscheduled

- A curriculum organized by module, section and exercise, with recommended progression, optional material, repeat attempts, mathematical notes, reflections and retrieval practice. Build content incrementally from actual teaching needs.
- Separate Lean verification, fidelity to the intended mathematics, independence and tutor feedback. Support learning without an integrated tutor. Keep hints on demand.
- Mathematical notebooks combining prose, LaTeX and executable Lean. Consider deeper proof inspection and auditing as needs emerge.
- Explore optional tutoring integrations, settings, device-specific interactions and sharing after the personal application matures. Public source distribution and a hosted multi-user service are separate decisions.

Editor work precedes curriculum development because it helps every current lesson. The curriculum requires a substantial body of content, and ongoing lessons will inform its design.

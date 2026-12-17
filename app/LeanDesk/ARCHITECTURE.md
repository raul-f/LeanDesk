# LeanDesk 0.4 · Architecture

The app serves one trusted local worksheet. Run npm from the repository root. npm workspaces link three packages under one lockfile.

| Directory | Responsibility |
|---|---|
| client | Vite, React and Monaco. App composes the editor and the Goal, Trace and History components. Shared Folio colors live in styles/tokens.css, and History and Trace use CSS Modules. |
| client/src/services | api.ts validates replies and classifies conflicts. session.ts manages cursor events, autosave, recovery, diagnostics, cancellation and reconnection. |
| shared/src/protocol.ts | Zod request and response schemas and the TypeScript types derived from them. |
| server/src | The Node HTTP listener checks the host, origin and content type. api/routes.ts validates requests and dispatches all ten endpoints. Storage and Lean processes have separate modules. |
| lean | TraceIndex.lean identifies source ranges. The language server supplies actual proof states. |
| tests | Vitest for schema and display rules, Node tests for Lean and storage, Playwright for the complete application. |

## Editing and checking

1. The server loads the current file and returns the workspace identity and disk digest. The client can offer earlier drafts for that workspace.
2. Edits start two independent timers. A sync sends the current buffer to Lean. A save supplies the last acknowledged disk digest and the new text.
3. A sync reply carries a token for that in-memory version. Goal, Trace and file diagnostic queries use the token. Cursor motion cancels obsolete goal queries. New document versions invalidate old results.
4. A superseded query returns HTTP 412. A conflicting disk state returns 409 and pauses saving. The file store rechecks the digest before replacing a file and archives the previous version.
5. The Trace parser starts in the background. Its cache stores positions for one document. Only the current server session supplies goals. The editor can display a goal while Trace or whole-file checks are pending.

## Running and packaging

The release ZIP includes client/dist, built by Vite, and server/dist/index.mjs, bundled by esbuild. The runtime needs Node and Lean. A source checkout needs npm ci and npm run build before npm start. Build products, private worksheets, browser reports and dependencies stay outside the source history.

Both modes listen on loopback and use the same HTTP API, port and worksheet convention. Development attaches Vite middleware and its WebSocket to the local listener. Production serves only the built assets and uses a restrictive content security policy. The application has no guest isolation or remote-access layer. Lean can execute commands as the current user.

Keep the application folder and LeanDesk-data in the same parent directory. Both server/src and server/dist resolve the application root two levels up. Use --data or LEANDESK_DATA to select a different dedicated directory.

## Regression checks

Run npm run check, npm run build, npm test and npm run test:browser. Browser tests create fresh data directories and import an example copy. Set LEANDESK_TEST_DEV=1 to exercise the development middleware instead. LEANDESK_CHROMIUM can point to a compatible local executable. The existing tests include intentionally invalid Lean buffers. These are diagnostics fixtures and are never installed as a worksheet.

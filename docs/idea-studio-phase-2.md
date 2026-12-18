# UnoWord Idea Studio · Phase 2 review

## Release boundary

Phase 1 is live at [Idea Studio](https://unoword.app/ideas?view=studio). The production deployment `dpl_3jGECaAdxk3rhPs1RUN4HGnBi8sv` serves commit `03151e4` from `release/web-studio-refresh`. Supabase received `20261217010000_idea_studio.sql`. The live page returned 200, an unauthenticated idea search returned 401 and permissions were checked in Supabase. No authenticated writes were made to production for testing. To roll back the app, restore Vercel deployment `dpl_5AAdQfgjdeJyjzGS7NnmXgHF8ptz` and retain the additive tables and any captured thoughts.

The Phase 2 release candidate is on local branch `feat/idea-studio-canvas`. Its database changes and code are awaiting review. The walkthrough and screenshot use synthetic thoughts in the actual built web app.

## Try the workflow

1. In a test build with the Phase 2 migration, open Ideas → Idea Studio. On a phone, choose Freeform Canvas from the list. Alternatively, open Ideas → Canvas inside the manuscript editor.
2. Pick All thoughts or a project. Capture a few memories. Drag the cards, select two with their selection controls, then choose New group. Name it and drag its heading. Move a card out and back in.
3. In Arrange, change color, move with the keyboard or change groups. Try Undo layout and Redo layout. Resize and expand a card. Use the canvas settings for snapping and background options.
4. Pan on empty space, pinch or use the zoom controls, and choose Fit all. Wait for Saved, refresh, and check positions and groups. Create another board and find an existing thought. Moving it there leaves the first layout intact.
5. Use Back and close Ideas. Verify the selection, scroll position, document text and writing count. Try the same workflow with Focus Mode.

## Data and interaction design

The existing thought remains the single source of text. The new migration `supabase/migrations/20261218010000_idea_canvas.sql` creates `writing_idea_boards` for names, groups and revisions and `writing_idea_positions` for board-specific placement and appearance. Owner-scoped foreign keys and RLS protect both. Authenticated Pro owners have read access. Changes go through `workspace_save_canvas` with owner, project, membership and revision checks. `workspace_idea_canvas` reads the board. Default boards require no insert until the first layout change. Apply this migration before deploying Phase 2. Rolling back to Phase 1 can leave both tables intact.

Native Pointer Events, animation frames and CSS transforms handle dragging and touch. This keeps the existing dependency and licensing footprint. Gesture handling, keyboard controls and viewport culling are maintained in this repository. Lazy-loaded canvas assets measured 11.08 kB JS and 2.57 kB CSS gzipped. Cards outside the viewport are culled and distant cards use a simplified presentation.

The first layout gesture records initial placements. Later saves batch changed placements at gesture completion. A revision guards against stale writes and a mutation ID handles lost acknowledgements. IndexedDB queues pending changes when available. Conflicts allow keeping a separate board or confirming a reload of the saved layout. Pan, zoom and grid preferences are local to the browser. Undo history is limited to 50 layout edits and resets on reload or a competing board revision. Capturing and archiving affect the set of cards eligible for layout undo. The canvas searches previews of up to 1,000 characters per thought. Open Edit for full text. No new AI calls, subscription changes or writing statistics were introduced.

## Local testing

The production frontend build, scoped lint, both PostgreSQL suites and the browser workflows were run locally. The browser uses Playwright Chromium with synthetic authentication and a fixture transport calling the SQL functions on isolated PostgreSQL 19. FastAPI is tested separately. No customer data was used.

| Thoughts | Reload to count | Initially rendered | Drag through save | Frame interval p95 | Fit all |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 1,073 ms | 16 | 312 ms | 17 ms | 72 ms |
| 100 | 1,067 ms | 31 | 304 ms | 33 ms | 76 ms |
| 250 | 1,136 ms | 31 | 326 ms | 17 ms | 92 ms |
| 500 | 1,124 ms | 42 | 354 ms | 33 ms | 128 ms |

Each size is one local run with a short animation-frame sample. Drag timing includes browser automation and a deliberate pause. Each measured drag made zero requests to save layout while moving and one batch after release. Fit all measures the time to render the expected card count. An earlier 500-card measurement before low-zoom simplification was 509 ms. These figures do not establish production latency or device limits.

### Verification results

- 62 backend tests passed with two Starlette TestClient deprecation warnings. A restricted-network rerun stalled, so the suite was rerun with network access and completed in 5.44 seconds.
- The SQL tests passed ownership isolation, anonymous and Pro gates, project validation, board separation, stale revisions, replay and layout persistence.
- The canvas workflow passed capture, repeated dragging, selection, grouping, movement between groups, color changes, keyboard movement, resize, expand, snap, undo and redo, reload, simulated touch, pinch, offline reconnect, lost acknowledgement and named board tests. Targeted axe checks passed.
- The regression workflow passed thought search, editing, archive and restore, recovery and tab conflict tests. Returning from the editor canvas preserved a nonempty selection, text, nonzero scroll position and active session count. Opening the Ideas shortcut in Focus Mode preserved text, selection and count.

## Files

- Web integration in `frontend/src/pages/Ideas.tsx`, `frontend/src/components/studio/{AppShell,IdeaDrawer,IdeaStudio}.tsx` and `frontend/src/lib/idea-studio.ts`.
- New canvas in `frontend/src/components/studio/IdeaCanvas.tsx`, `frontend/src/lib/{idea-canvas,use-canvas-gestures}.ts` and `frontend/src/styles/idea-canvas.css`.
- API endpoints and errors in `backend/routers/ideas.py` and `backend/lib/projects.py`. The migration is listed above.
- Tests in `backend/tests/test_idea_studio.py`, `tests/idea-canvas.postgres.cjs`, `tests/idea-studio.browser.cjs` and `tests/helpers/{idea-canvas-flow,idea-postgres}.cjs`. This report is `docs/idea-studio-phase-2.md`.

## Reproduce

Follow [the Phase 1 local setup](idea-studio-phase-1.md#reproduce-in-isolation) through the temporary PostgreSQL startup, including the build, backend tests, socket and browser variables. Run sequentially on an empty disposable cluster.

```bash
node tests/idea-studio.postgres.cjs
node tests/idea-canvas.postgres.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

The fixture rolls back test records. Physical touch devices, screen readers, authenticated cross-device traffic and production-scale concurrency remain unverified. Before release, check those interactions on a staging account, including moving the same board on two devices. Phase 3 requires separate approval.

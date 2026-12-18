# UnoWord Idea Studio · Phase 5 review

## Release status

Phase 4 Timeline is live at [UnoWord](https://unoword.app/ideas?view=studio). The production deployment `dpl_EpNxTTNissVCZhM6Ad5dtWyTKUkY` serves commit `f766b07`. The existing Supabase database received `20261220010000_idea_timeline.sql`. Checks covered the deployment aliases, HTTP 200 for the studio page, HTTP 401 for an unsigned Timeline request, RLS and restricted grants. No real user's content was written for these checks. To roll the web and API release back, restore deployment `dpl_CqfPg415fm5pxjwDmbvWBh1JQs2J` and retain the additive database objects.

Phase 5 is local on `feat/idea-studio-mind-map`. Its database migration has run only in an isolated test database. No Clarity Assistant calls or changes to subscriptions, activity tracking, or extension permissions are included.

## Try the map

1. In the Phase 5 build, open Ideas → Idea Studio, choose a project and capture at least three thoughts. A named board uses the cards placed on that board. Choose Mind Map in the Canvas toolbar.
2. Select an idea and choose Central theme. A star and gold border distinguish the theme. This designation is optional, can be applied to multiple thoughts and leaves their wording and location intact.
3. Choose Connect, find a second thought and optionally label the relationship. Save connection. The arrow points from the first thought to the second. You can also start with Connect and choose both endpoints or Shift-select two cards. The reverse direction can carry a different label.
4. Select the theme to highlight its neighbors. Focus branch shows its immediate connections. Expand branch reveals the next level, and Show all returns to the board. The connection count on each thought opens a list with direction, label and navigation to each related thought.
5. Move a thought by dragging or select it and use the arrow keys on the map. Shift moves in larger steps. Enter opens its connections and Escape clears selection. Find thought prioritizes central themes and centers a match at a readable size. The zoom controls, wheel, trackpad and touch gestures use the existing Canvas interactions.
6. Choose a line label or the pencil beside a relationship to rename or remove it. Undo or redo using the toolbar. Reload and reopen the map to check the saved positions. Compare the other views and manuscript with their previous state. The separate pencil on a thought edits its actual text in every view.

## Architecture and files

| Area | Changes |
| --- | --- |
| Web | `frontend/src/components/studio/IdeaCanvas.tsx` opens the lazy-loaded `MindMap.tsx` in the same directory. `frontend/src/styles/idea-map.css` uses studio colors and motion preferences. |
| Interaction and persistence | `frontend/src/lib/idea-canvas.ts` and `frontend/src/lib/use-canvas-gestures.ts` share gestures, save handling and bounded undo history. Separate map keys isolate the viewport, pending changes and tab updates. |
| API | `backend/routers/ideas.py` adds POST `/workspace/ideas/map` and PUT `/workspace/ideas/map/save`. `backend/lib/projects.py` maps validation and conflict errors. |
| Database | `supabase/migrations/20261221010000_idea_mind_map.sql` adds `writing_idea_maps`, `writing_idea_map_nodes`, `writing_idea_connections`, `workspace_idea_map` and `workspace_save_idea_map`. |
| Tests | `backend/tests/test_idea_studio.py`, `tests/helpers/idea-postgres.cjs`, `tests/idea-map.postgres.cjs`, `tests/idea-studio.browser.cjs` and `tests/helpers/idea-map-flow.cjs` |
| Documentation | `docs/idea-studio-phase-5.md` |

The map uses existing thought IDs and authorized previews. Each board has its own positions, expanded state, widths, themes and directed relationships. Filtering by active board membership hides links to archived or removed thoughts. Restoring the thought and membership reveals its saved links. Each directed pair has one optional label of up to 80 characters. A self-link is invalid.

The SQL functions use the existing workspace permissions. The tables have RLS, authenticated owner and Pro read checks, composite owner keys and no direct authenticated writes. The write function verifies the signed-in account, entitlement, project, board and both endpoints. A single revision covers the batch. A repeated last mutation is acknowledged once. A stale revision stops saving until the writer explicitly discards the pending changes and reloads. An open label dialog detects a refreshed relationship and blocks stale edits.

Moving a card updates the local drawing. The first layout change stores initial positions. Subsequent saves send changed positions or relationships on completion. IndexedDB retains pending changes when available. Undo history is local to the open view, with up to 50 steps. SVG paths use the existing pointer gestures and viewport filtering. No new runtime dependencies were added. The dedicated production chunks were 5.62 kB JavaScript and 1.46 kB CSS gzipped, excluding shared code.

## Local measurements

| Thoughts | Links | Open | Fit all | Search |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 24 | 404 ms | 76 ms | 31 ms |
| 100 | 99 | 473 ms | 115 ms | 22 ms |
| 250 | 249 | 422 ms | 364 ms | 43 ms |
| 500 | 499 | 499 ms | 118 ms | 57 ms |

One Chromium observation per size. Open covers clicking Mind Map on a ready Canvas through the saved state and expected counts. Fit covers the click through mounting the full overview. Search covers filling the search field through a single matching button. The seeded graph extends a small branch with a chain. Timings include browser automation and scheduling. They do not predict production performance or latency on dense graphs.

## Verification

- Production frontend build, TypeScript, scoped lint, motion tokens and branding checks passed. The build reported existing mixed import and large chunk warnings. The backend test selection passed 65 tests with two Starlette TestClient deprecation warnings.
- Five PostgreSQL suites passed. Map checks exercised cross-account isolation, Pro access, project and named board membership, self-link rejection, replay, atomic rejection, stale saves, archival and restoration, removal, and independent placement.
- Playwright ran the built UI with a local HTTP adapter, synthetic account and memoir content, and real SQL functions on disposable PostgreSQL 19. FastAPI was tested separately. The six-card workflow set a central theme, created five links, changed labels, removed a connection, exercised undo and redo, navigated a branch and reopened the project. It compared the Canvas, Storyboard, Timeline and manuscript records before and after. They matched. Each measured drag sent zero writes during movement and one on release.
- Keyboard and emulated touch movement, phone search, project switching, lost acknowledgement, offline reconnection, conflicting saves and a relationship changed during an open edit passed. Targeted axe checks passed on the desktop map, phone relationship dialog and Spanish dark tablet with reduced motion at widths of 1440, 390 and 768 pixels respectively.
- Prior browser regressions passed for Timeline dates and filters, Storyboard planning with 20 thoughts and two manuscripts, outline creation, freeform gestures through 500 cards, capture, search, draft recovery, tab conflicts, safe navigation, account switching, editor selection, scroll, Focus Mode and session word counts.
- The walkthrough uses the actual local UI with synthetic thoughts and the initial page load trimmed. The 1440 × 1000 H.264 recording runs 28.32 seconds and was decoded end to end.

## Limits and release preparation

Search covers the first 1,000 characters of each thought. Open the full thought to read more. Create new thoughts on the Canvas. Mark an existing thought to create a theme. Lines can cross other cards on dense maps. The relationship list remains available when a label is obscured. The overview hides labels and simplifies cards at low zoom. Use Find thought to return to a readable scale.

This workflow requires an initial online load. A conflict requires manual review and reapplication after reload. Label edits are drafts until Save connection. Physical phones, screen readers, simultaneous physical devices, hosted authenticated writes and the production database version were not tested for Phase 5.

After approval, verify a recovery point, validate the migration in staging, and exercise two real test accounts through the hosted stack. Apply the new migration before releasing the new API and web client. Roll back the application to the Phase 4 deployment if necessary. Keep the additive tables and pending browser changes intact.

## Reproduction

Follow the [Phase 1 setup](idea-studio-phase-1.md#reproduce-in-isolation) through cluster startup, including the environment variables. Only use an empty disposable local cluster. From the repository root, run the following sequentially.

```bash
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py)
for name in studio canvas storyboard timeline map
do
  node "tests/idea-$name.postgres.cjs" || exit 1
done
IDEA_MAP=1 IDEA_MAP_SCALE=1 IDEA_SCREENSHOTS="$TEMP_IDEAS/map" node tests/idea-studio.browser.cjs
IDEA_TIMELINE=1 node tests/idea-studio.browser.cjs
IDEA_STORY=1 node tests/idea-studio.browser.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
# Optional recording with Playwright's FFmpeg installed
IDEA_MAP=1 IDEA_MAP_DEMO=1 IDEA_VIDEO="$TEMP_IDEAS/video" node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

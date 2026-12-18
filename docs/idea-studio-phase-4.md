# Idea Studio · Timeline review

## Release boundary

Phase 3 is live on [UnoWord](https://unoword.app/ideas?view=studio). Open Freeform Canvas → Storyboard. Production deployment `dpl_CqfPg415fm5pxjwDmbvWBh1JQs2J` serves [commit 088acce](https://github.com/felipeoracio/unoword/commit/088acce98d9e11cc0e2b41d5b5ffe273c3a9aaa2) from `release/web-studio-refresh`. The first preview rejected a spelling variant in the Phase 3 report. The follow-up commit only corrected that spelling. The production domain returned HTTP 200 for the page and 401 for unsigned POST requests to both Storyboard and manuscript ideas. No authenticated customer writes were used to verify production.

The existing Supabase project received `20261219010000_idea_storyboard.sql`. All four new tables have row-level security, anonymous reads and direct authenticated updates are denied, and anonymous callers cannot execute the save RPC. To roll back Phase 3, restore Vercel deployment `dpl_Aj9q9tN5DoD8gvnbFRxw6bVbzstf` and retain the additive tables.

Phase 4 is local on `feat/idea-studio-timeline`. Its migration and code await approval. No Phase 5 work is included.

## Walkthrough

1. In the Phase 4 build, open Ideas → Idea Studio → Freeform Canvas. Select a project or named board. Choose Timeline beside Storyboard. In the manuscript editor the entry point is Ideas → Canvas → Timeline.
2. Choose Add date on an undated thought. Choose One date or Date range. Supply a four-digit year and only as much detail as you know. Month and day are optional. Check Approximate if needed. Specify an optional theme and select Save details.
3. Try Decades, Years and Months. Jump to a period with the navigation buttons or find an event using the theme and date filters. Search combines the visible thought preview, localized date and theme. Selecting Undated in Event details clears both dates while retaining the theme.
4. The pencil opens the existing thought editor. Return to the canvas and open Storyboard to verify the original order. Review the linked manuscript in the editor.

## How dates work

- Each thought has one optional event and one optional free-form theme shared across its projects and boards. The owner and idea IDs reference the existing thought. The event stores no manuscript or idea text.
- Each date keeps precisely the supplied year, year and month, or full Gregorian date. A range may use different precision at each end. The endpoints are compared at their common precision, so an end year that includes the start month is valid. Approximate applies to the whole event. No time zone changes the displayed day.
- Ranges appear once under their start period. Year-only entries retain year headings in month view. Less precise entries sort first within a shared prefix. Undated memories appear separately at the end. No event date is inferred from capture time, layout or manuscript order.
- The draft is validated locally. Save details confirms the change, including clearing a date. The browser retains an unconfirmed write in account-scoped IndexedDB when available. Each mutation has a unique replay ID and an expected revision. Errors expose pending status. A conflict shows both versions when available and requires a confirmed reload before reapplying a change. There is no automatic overwrite.
- The SQL read function reuses the Phase 2 project and board authorization and filters named-board membership. The write function checks the authenticated Pro owner and active thought, validates both dates, and updates only the event record. The table has RLS and no direct client write grants. No changes to AI access, activity, subscriptions, pricing or extension permissions.

## Files

| Area | Paths |
| --- | --- |
| New web code | `frontend/src/components/studio/Timeline.tsx`, `frontend/src/lib/idea-timeline.ts`, `frontend/src/styles/idea-timeline.css` |
| Integration | `frontend/src/components/studio/IdeaCanvas.tsx`, `frontend/src/components/studio/ThoughtField.tsx` |
| API | `backend/routers/ideas.py`, `backend/lib/projects.py` |
| Local migration | `supabase/migrations/20261220010000_idea_timeline.sql` adds `writing_idea_events`, `workspace_idea_timeline` and `workspace_save_idea_event` |
| Tests | `backend/tests/test_idea_studio.py`, `tests/helpers/idea-postgres.cjs`, `tests/idea-studio.browser.cjs`, `tests/idea-timeline.postgres.cjs`, `tests/helpers/idea-timeline-flow.cjs` |
| Documentation | `docs/idea-studio-phase-4.md` |

## Local performance

The Timeline is lazy-loaded with no new runtime dependencies. Production bundle sizes were 6.20 kB JS and 2.06 kB CSS gzipped. Rendering is capped at 80 cards per page. Filters and period navigation still cover the full board.

| Thoughts | Initial open | Revised open | Initial search | Revised search |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 366 ms | 421 ms | 28 ms | 19 ms |
| 100 | 396 ms | 430 ms | 44 ms | 34 ms |
| 250 | 517 ms | 471 ms | 123 ms | 35 ms |
| 500 | 741 ms | 529 ms | 604 ms | 41 ms |

One local Playwright run per version and size. Open measures from clicking Timeline on a ready canvas to confirming the expected mounted card count. Search measures from filling the query through a single visible result across all pages. Small boards opened a little slower in this sample. Browser automation, scheduling and rendering are included. These observations do not establish production speed or server CPU savings. The browser still receives previews of all thoughts in scope.

## Checks and limits

- Frontend production build, scoped lint and branding checks passed. Vite emitted existing warnings on chunk size and mixed static and dynamic imports. The three backend modules passed 64 tests with two Starlette TestClient deprecation warnings.
- All four disposable PostgreSQL suites passed, including owner isolation, entitlement checks, scope, archive behavior, invalid dates, leap years, mixed precision, idempotent retry and stale revision rejection.
- The browser workflow used an eight-thought memoir with saved placements, two chapters, a pin and a manuscript. Before editing text, it compared the actual storyboard, positions, thought rows, document associations and manuscript rows before and after chronology changes. They matched. It then opened the original storyboard, verified chapter order, returned to Timeline and edited one thought. There were no activity or document writes during this flow.
- Tested undated entries, ranges, day/month/year precision, approximate dates, clearing dates, filtering, search, period focus, reload, lost acknowledgement, offline retry, and a competing SQL update. The larger run also checked previous and next pages and jumping to the final undated section.
- Prior browser regressions passed, including the 20-thought memoir and outline workflow, freeform drag and touch simulation at up to 500 cards, capture and recovery, account switching and preservation of editor selection, scroll, session count and Focus Mode.
- Targeted axe checks passed for the date dialog, desktop view and Spanish dark-mode tablet view with reduced motion. Chromium widths included 320, 390, 768 and 1440 pixels. The MP4 is a 14.88-second recording of the actual local UI with synthetic examples and the initial page load trimmed. Its 1440 × 1000 H.264 stream was decoded successfully.

The browser fixture uses synthetic authentication, a local HTTP adapter, the built app and real SQL functions on an isolated PostgreSQL 19 cluster. FastAPI was exercised separately. Physical phones, screen readers, simultaneous physical devices, hosted Pro writes and PostgreSQL 17 integration for Phase 4 are unverified. These tests do not measure production performance.

Filters operate on up to 1,000 characters of thought preview. Use the pencil to access the full thought. The date form requires explicit confirmation. Unconfirmed form edits are not persisted. A failed confirmed save blocks further event changes until it is resolved. Cold offline loading is unsupported. Individual events have one theme. No dates before year 1 or after 9999 are supported.

## Reproduction

Follow the [Phase 1 setup](idea-studio-phase-1.md#reproduce-in-isolation) through the disposable cluster startup, including the test environment variables. Never use the fixture with a shared database. Run these commands sequentially from the repository root with the backend environment activated.

```bash
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py)
node tests/idea-studio.postgres.cjs
node tests/idea-canvas.postgres.cjs
node tests/idea-storyboard.postgres.cjs
node tests/idea-timeline.postgres.cjs
IDEA_TIMELINE=1 IDEA_TIMELINE_SCALE=1 IDEA_SCREENSHOTS="$TEMP_IDEAS/timeline" node tests/idea-studio.browser.cjs
IDEA_STORY=1 node tests/idea-studio.browser.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
# Optional paced video capture with Playwright ffmpeg installed
IDEA_TIMELINE=1 IDEA_TIMELINE_DEMO=1 IDEA_VIDEO="$TEMP_IDEAS/video" node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

After approval, apply the additive Timeline migration before deploying the app. Check the authenticated workflow on a test account. Rollback can restore the Phase 3 deployment and leave the new event table intact.

# Idea Studio · Storyboard and manuscript integration

## Release status

Phase 2 is live on [UnoWord](https://unoword.app/ideas?view=studio). GitHub branch `release/web-studio-refresh` and Vercel production deployment `dpl_Aj9q9tN5DoD8gvnbFRxw6bVbzstf` use commit `d2bdba5`. The existing Uno Word Supabase project received `20261218010000_idea_canvas.sql`. Production checks confirmed both new tables have RLS, no anonymous read or save access and no authenticated direct update. The public page returned 200 and signed-out access to the canvas API returned 401. No customer account writes were used for verification.

Phase 3 is local on `feat/idea-studio-storyboard`. It has no production migration or deployment. Phase 4, Timeline, has not started.

## Writer walkthrough

1. In the Phase 3 test build, open Ideas → Idea Studio, choose a project, capture some thoughts and choose Storyboard from the canvas toolbar. The same path is available through the editor’s Ideas → Canvas overlay. On smaller screens choose Freeform Canvas from the list first.
2. Open the three-dot menu on a column to name it, reorder it, select its cards or associate it with a chapter document. Use Add column for additional chapters. Removing a column requires confirmation and moves its cards to the indicated remaining column.
3. Drag a card into a column or above or below another card. Select multiple cards and choose Move to. Card menus also provide keyboard and touch alternatives. A card's text opens the existing thought editor.
4. Pin an important card. In its menu select one or more documents and save the links. Chapter links follow the cards in that column. Explicit links stay with the card across moves.
5. Open each manuscript and choose Ideas. This document combines explicit and inherited links, with duplicates removed. Pinned ideas are accessible across documents. The editor keeps the manuscript mounted.
6. Choose cards or select a chapter’s cards, then choose Create outline. With no selection the preview includes all populated columns. Check the headings, order and original text. Cancel or choose Create new document. The new draft opens through a separate link and can be edited in the existing editor.

## Implementation and data boundaries

- The lazily loaded Storyboard uses native browser drag events with discrete menu actions for touch and keyboard users. It adds no runtime dependencies. The production build measured 6.89 kB JS and 1.50 kB CSS gzipped for the Storyboard chunk.
- `supabase/migrations/20261219010000_idea_storyboard.sql` creates four owner-scoped tables. `writing_storyboards` tracks board revision, `writing_story_columns` holds names, chapter links, collapse state and ordered card IDs, `writing_idea_marks` tracks per-card pin and link revisions, and `writing_idea_documents` links the same idea to multiple documents. No copy of thought content is stored in these tables. The unassigned column keeps a stable identity independently of visual order.
- RLS limits reads to the Pro owner. Direct table writes are revoked. The read functions use invoker privileges. The write functions use a fixed empty search path, verify entitlement and ownership, and check board membership, document ownership and revision. A mutation ID permits safe retry after a lost response.
- Layout saves replace only the ordered metadata for that board within one transaction. A gesture saves on drop. Pending updates are cached by owner and mutation in IndexedDB. The UI waits for acknowledgement before showing Saved. A conflict asks the writer before discarding a pending change. No automatic merge occurs.
- The outline preview uses original thoughts and fetches complete text on demand for longer cards. Confirmation calls the existing document save route with revision zero, a new ID and AI access off. Retries in the same preview reuse the ID. This creates an independent draft. Editing that document does not synchronize back to the source cards.
- No changes to billing, AI context, entitlements, writing activity or canvas storage. No AI requests are involved.

## Changed files

| Area | Paths |
| --- | --- |
| New UI and state | `frontend/src/components/studio/Storyboard.tsx`, `StoryOutline.tsx`, `ManuscriptIdeas.tsx`, `frontend/src/lib/idea-storyboard.ts`, `frontend/src/styles/storyboard.css` |
| Existing UI | `frontend/src/components/studio/IdeaCanvas.tsx`, `AppShell.tsx`, `IdeaDrawer.tsx`, `frontend/src/pages/WritingEditor.tsx`, `frontend/src/styles/idea-studio.css` |
| Server | `backend/routers/ideas.py`, `backend/lib/projects.py`, the migration above |
| Verification | `backend/tests/test_idea_studio.py`, `tests/helpers/idea-postgres.cjs`, `tests/idea-studio.browser.cjs`, `tests/idea-storyboard.postgres.cjs`, `tests/helpers/idea-storyboard-flow.cjs` |
| Report | `docs/idea-studio-phase-3.md` |

## Verification

- Production frontend build and scoped frontend lint passed. Vite reported existing chunk size and mixed dynamic/static import warnings. The three backend test modules passed 63 tests with two TestClient deprecation warnings.
- All three local PostgreSQL suites passed. Coverage includes cross-account isolation, unauthorized document and board associations, archive visibility, direct write denial, Pro checks, revision conflicts, retries and filtering.
- In Chromium, the memoir workflow captured 20 distinct thoughts in the Memoir project. It added, renamed, reordered, collapsed, expanded and removed columns, dragged cards across and within chapters, moved selections and used menu controls. It verified pin retry after a lost confirmation, reconnect after an offline change, and persistence after reload.
- Two chapter documents each showed the expected seven ideas, including one card linked explicitly to both documents. The test canceled a preview and confirmed the document records were unchanged. Approval created one new document containing a heading and six thoughts in the selected order. The editor opened that outline. SQL comparisons confirmed the two original manuscripts, the 20 original cards and all existing canvas placements stayed unchanged. The workflow sent no activity updates.
- An additional case moved the unassigned column away from the first position, captured a 21st thought, verified it stayed out of the linked chapter, and edited it on the storyboard. The test fixture uses a per-insert clock for creation times because all simulated requests share one rollback transaction.
- Targeted axe checks passed on the populated storyboard. The 390 × 844 viewport check found no page overflow. Canvas and capture regressions passed, including the editor’s nonempty selection, nonzero scroll, active word count, Focus Mode, account switch, draft recovery, stale tabs and the mobile drawer.
- The recorded walkthrough uses a local build in Playwright with synthetic data. Playback is slowed and excerpts are trimmed. The 1440 × 1000 MP4 was decoded without errors.

### Scope and limitations

These tests used a disposable PostgreSQL 19 cluster with real migrations and document-save SQL, a built web application, synthetic authentication and a local HTTP fixture. FastAPI authorization was tested separately. The production project runs PostgreSQL 17. Physical tablets, phones, screen readers, simultaneous physical devices and the full authenticated hosted path remain unverified.

The Storyboard uses menu-based movement on touch devices. It serializes saves to protect ordering and sends the current column metadata after a completed move. An offline change can be retried on reconnection or when the same board reopens. Further changes wait for that save. Cold offline loading and automatic merging of simultaneous moves are unsupported. A writer must review a conflict and reload before reapplying it. The outline is a snapshot. Keeping the same preview open for retry after a lost response protects against duplicate document creation.

## Reproduction

Use the dependency, environment variable and disposable PostgreSQL setup in [Phase 1](idea-studio-phase-1.md#reproduce-in-isolation). Run these commands sequentially from the repo root with the backend environment activated. The SQL fixtures require an empty, isolated PostgreSQL cluster. They create temporary roles and tables inside a transaction and must never be pointed at a shared database.

```bash
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py)
node tests/idea-studio.postgres.cjs
node tests/idea-canvas.postgres.cjs
node tests/idea-storyboard.postgres.cjs
IDEA_STORY=1 IDEA_SCREENSHOTS="$TEMP_IDEAS/story" node tests/idea-studio.browser.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

For raw video, install the Playwright ffmpeg binary in the test environment and set `IDEA_VIDEO` to a recording directory during the Storyboard run.

After approval, verify the migration on the target database, apply it before the corresponding app release and check the authenticated workflow. To roll the application back, restore the Phase 2 deployment above and retain the additive tables. Outlines already created remain regular UnoWord documents.

## Canvas regression measurements

Local Chromium, two CPU quota, one short drag per size per run. The first run shared the machine with media processing during part of the test. The repeat ran without that work. All measured drags sent zero layout saves during movement and one batch after release.

| Cards | First Fit all | Repeat Fit all | Repeat reload | Repeat drag through acknowledgement | Repeat frame gap p95 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 74 ms | 78 ms | 1,108 ms | 298 ms | 17 ms |
| 100 | 135 ms | 89 ms | 1,147 ms | 331 ms | 33 ms |
| 250 | 376 ms | 150 ms | 1,376 ms | 1,204 ms | 541 ms |
| 500 | 384 ms | 125 ms | 1,176 ms | 591 ms | 183 ms |

The 500-card first drag took 987 ms with a 133 ms p95 frame gap. The 250-card first drag took 739 ms with a 67 ms gap. Movement timings include automation, a deliberate wait and the save. The long gaps on the repeat warrant profiling on representative hardware before making any smoothness claim. These are short samples and cannot establish production latency or the cause of the pauses. They measure Freeform Canvas. No comparable large Storyboard benchmark was run.

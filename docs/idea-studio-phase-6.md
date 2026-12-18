# UnoWord Idea Studio · Phase 6 review

## Release status

**Phase 5 is live.** The GitHub release branch `release/web-studio-refresh` advanced from `f766b07` to [aa65267](https://github.com/felipeoracio/unoword/commit/aa65267ea54d96cd8a44f4f4521c3e5228390dee). The Vercel preview `dpl_82GurpLLiKnYPA68tcKfhBdPpm23` and production deployment `dpl_57WhR9BFJnjPJ2eu2r7ZuM6YUfDm` reached READY. The production alias for [UnoWord](https://unoword.app/ideas?view=studio) resolved to the approved commit. The Ideas page returned HTTP 200 and an unsigned map POST returned 401.

Supabase applied `20261221010000_idea_mind_map.sql` as `idea_mind_map` to the existing project. Verified RLS on all three new tables, no anonymous reads or RPC execution, no direct authenticated updates and authenticated execution of both map functions. No authenticated production test writes. For rollback, restore deployment `dpl_EpNxTTNissVCZhM6Ad5dtWyTKUkY` and retain the additive tables and pending changes.

**Phase 6 is local** on `feat/idea-studio-clarity`. No new database migration, entitlement, usage category, subscription change, dependency or extension permission is needed. Phase 7 has not started.

## Try Clarity Assistant

1. In the Phase 6 build, open Ideas → Idea Studio, pick a board and capture a few thoughts. Choose Clarity Assistant on the Canvas. A prior selection is carried into the dialog up to the selection limit. The default additional context is None.
2. Choose Discover themes, check two or more thoughts and review the context before choosing Get suggestions. Each result has an expandable list of related thoughts. Dismiss and restore one, edit the title or membership of another, then choose Create group. The cards move to a new area on the right. Undo last change restores previous positions and memberships.
3. Choose Find connections to see directed pairs. Edit the relationship label, reverse the direction or dismiss a suggestion. Add connection persists the link on this board’s Mind Map. Existing directed pairs cannot be silently overwritten. Undo is available during review. The Mind Map also supports removing saved links later.
4. Suggest organization proposes groups. Explore deeper takes one thought. Identify gaps invites reflection across one or more thoughts. Accept questions individually and download them with the related thought previews before closing. The question shortlist and unconfirmed edits last only for the review.
5. Suggest an outline supports chronological, thematic, nonlinear, character-focused, transformation-focused or custom structures. Accept, edit and reorder sections. Preview outline shows the chosen headings and the writer’s original cards. Create new document requires separate confirmation and uses a fresh document ID with AI sharing off. No coaching question is inserted into the manuscript. The original cards remain intact.

## Data and permissions

- The browser sends board, project, selected card IDs and revisions, language and intent. Optional resource IDs and a custom outline preference require explicit selection. The API requires a trusted origin, verified owner and existing Pro workspace access. Responses are private and non-cacheable in the browser.
- The server rechecks active membership using the JWT-scoped map function, including on retry. Up to 24 selected cards contribute 500 characters each. Boards with up to 24 cards have a Select board option. Larger boards support search and explicit subsets. Only numbered excerpts go to the model. Unknown references, self-links, repeated outline membership and stale card versions are rejected.
- The default sends no Library, profile, manuscript, feedback, session or project context. Choosing Writing profile adds only writing goal, style, audience, primary topics and exclusions. Current project adds name and description plus authorized Library excerpts. Selected resources permits up to five eligible sources or documents. All authorized projects retains existing document sharing restrictions. Project-wide modes use at most five sources and five documents, each with a title and up to 500 characters of context. Resource retrieval is filtered again against resolved IDs. New requests reset the optional scope.
- The existing provider's structured workspace call receives the coaching policy and treats card text as untrusted evidence. The response schema accepts only headings, questions and numeric references. The backend validates the references and coaching policy before resolving them to actual IDs. Semantic quality still depends on the model and the writer's review.
- One validated response uses one existing Writing Guidance request via the shared reservation, cost accounting, completion and release flow. The request ID and fingerprint bind retries to the reviewed request and current evidence. The existing private replay cache retains the result under its normal policy. No suggestions are written to general personalization history.
- The assistant endpoint has no write access path for organizing thoughts. The browser applies individual approved actions through the existing Canvas or Mind Map queue, revision checks and recovery storage. The outline uses the existing document creation path. These actions do not modify original thought text. No manuscript activity is recorded for brainstorming.

## Implementation files

| Area | Files |
| --- | --- |
| API and provider | `backend/routers/ideas.py`, `backend/lib/idea_clarity.py` |
| Web and integration | `frontend/src/components/studio/ClarityAssistant.tsx`, `ClarityReview.tsx`, `IdeaCanvas.tsx`, `StoryOutline.tsx` in that directory |
| Viewport and styling | `frontend/src/lib/use-canvas-gestures.ts`, `frontend/src/styles/idea-canvas.css`, `frontend/src/styles/idea-clarity.css` |
| Tests | `backend/tests/test_idea_clarity.py`, `tests/idea-clarity.postgres.cjs`, `tests/idea-studio.browser.cjs`, `tests/helpers/idea-clarity-flow.cjs` |
| Documentation | `docs/idea-studio-phase-6.md` |

## Verification and limits

- Production build, TypeScript, scoped lint, motion and branding checks passed. Existing Vite chunk size and mixed import warnings remain. Clarity loads on demand. Its dedicated JavaScript and CSS chunks were 7.03 kB and 0.92 kB gzipped, excluding shared modules.
- The six backend modules below passed 112 tests. Two Starlette TestClient deprecation warnings remain. Clarity tests inspected provider input, validation, foreign IDs, unselected text, all context modes, entitlement rejection, quota denial, duplicate request handling, replay and provider failure using controlled dependencies.
- Six disposable PostgreSQL suites passed. Clarity used the real SQL functions from migrations against synthetic accounts and a minimal Library schema. It verified source revocation, cross-account rejection, project and document targeting, explicit resource selection, no-context and profile-only exclusions and named board membership.
- Chromium exercised all six tools, editing, dismissal, restoration, group and map undo, question download, a limit response, service failure and retry, outline reordering, a separate new document, and unchanged original thoughts, drafts, chapter arrangement and chronology. Targeted axe checks covered desktop setup and review, phone setup and Spanish dark tablet setup with reduced motion.
- Regression workflows passed for Mind Map, Timeline, the 20-thought Storyboard, Canvas interaction at up to 500 thoughts, capture, reload, offline recovery, tab conflicts, account switching, editor selection, scroll, Focus Mode and session words. The local 500-card Canvas sample took 1,167 ms to load and 170 ms to fit. These are single observations on the manual Canvas. AI inference time remains unmeasured.
- The 13.92-second MP4 shows the local build using sample cards and fixed coaching responses. Its H.264 stream was decoded end to end. The web fixture uses test authentication, an HTTP adapter and real SQL for writes. FastAPI and the PostgreSQL context functions were tested separately. No production user data or paid AI requests were used.
- A live provider key was unavailable locally. Response quality, latency, multilingual behavior with a real model, hosted Pro writes, physical devices and screen readers still need validation. Before a public rollout, use a dedicated staging Pro account to test a second account's isolation, a disabled document, quota reporting, real English and Spanish coaching and an interrupted request. Preserve the existing Phase 5 deployment for rollback. There is no Phase 6 schema rollback.

## Reproduction

Follow [the isolated Phase 1 setup](idea-studio-phase-1.md#reproduce-in-isolation) through cluster startup and set its test environment variables. Use a disposable empty local PostgreSQL cluster only. Run sequentially from the repository root with the backend environment active.

```bash
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_clarity.py tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py tests/test_workspace_ai.py tests/test_ai_quota.py)
for name in clarity studio canvas storyboard timeline map
do
  node "tests/idea-$name.postgres.cjs" || exit 1
done
IDEA_CLARITY=1 IDEA_SCREENSHOTS="$TEMP_IDEAS/clarity" node tests/idea-studio.browser.cjs
IDEA_MAP=1 node tests/idea-studio.browser.cjs
IDEA_TIMELINE=1 node tests/idea-studio.browser.cjs
IDEA_STORY=1 node tests/idea-studio.browser.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
# Optional recording with Playwright FFmpeg installed
IDEA_CLARITY=1 IDEA_CLARITY_DEMO=1 IDEA_VIDEO="$TEMP_IDEAS/video" node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

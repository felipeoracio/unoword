# Idea Studio · Phase 7 review

## Release status

Phase 6, Clarity Assistant, is live on unoword.app. Vercel production deployment `dpl_8UcerqjkH9rqKvsoQKqASTCzrXZV` serves `f0d9e181475410269c53cb6d2c02f75c47e8ac89` from `release/web-studio-refresh`. No Phase 6 migration was required. Both production aliases matched the promoted revision. The Studio route and AI status endpoint returned HTTP 200, with OpenAI and retrieval configured. The signed-out session and Clarity endpoints returned 401. No signed-in Pro session was available to test live model output or credit deduction. The previous production deployment is `dpl_57WhR9BFJnjPJ2eu2r7ZuM6YUfDm`.

Phase 7 is local on `feat/idea-studio-rich-capture`. The new migration has run only in isolated PostgreSQL fixtures. Production bucket and schema checks were read-only. Deployment and Phase 8 require approval.

## Try the workflow

1. In a test build with the migration installed, sign in with a Pro test account and open Library → Ideas. From Ideas → Idea Studio, choose List view for the same capture tools.
2. Choose Brain Dump. Write a few short thoughts with blank lines between them. Try keeping one idea, splitting at blank lines, or entering three hyphens on a line to mark a boundary. Select Inbox or a project. Preview cards, review the original words and confirm. Up to 50 cards and 20,000 characters can be submitted together.
3. Edit a thought and open Details & attachments. Enter a title, custom category, comma-separated tags, place, people or notes. Check the save indicator and reopen the card. The thought body and details have separate revision checks.
4. Attach a website, existing Library source or document. Open its preview, hide it and restore it. Attach an image, PDF or supported audio file. Preview images and audio in the card. Download PDFs to review in a trusted viewer.
5. Choose Voice and grant microphone access if desired. Record, stop, listen, then reload before attaching. Open Voice on the same card to retrieve the local clip. Download, discard or attach it. Recordings stop after two minutes or at the size guard. Closing the recording panel stops capture. Unfinished recordings can be lost on abrupt page termination.
6. On a browser reporting an installed local English (US) or Spanish (Spain) speech pack, explicitly enable transcription before recording. Review the transcript before choosing Copy transcript to notes. Copy it before attaching the audio. Only the recording is attached by that action. No remote transcription fallback, AI request or pack download occurs.
7. Return to the list and search a name or note. Combine More filters with project, Inbox or Archive. Filter by tag, category, named board, saved Canvas color, attachment type, pinned status, linked manuscript or event period, including undated cards. Manuscript filtering uses direct associations. Linking a Library reference leaves AI scope and manuscript associations unchanged.

## Changes and safeguards

| Area | Files |
| --- | --- |
| Web | `frontend/src/components/studio/` with IdeaStudio.tsx, ThoughtField.tsx, ThoughtCapture.tsx, ThoughtExtras.tsx and VoiceCapture.tsx |
| Data and presentation | `frontend/src/lib/idea-studio.ts`, `frontend/src/styles/idea-rich.css` |
| Backend | `backend/routers/ideas.py`, `backend/lib/idea_files.py` |
| Migration | `supabase/migrations/20261222010000_idea_rich_capture.sql` |
| Tests | `backend/tests/test_idea_studio.py`, `tests/idea-rich.postgres.cjs`, `tests/idea-studio.browser.cjs`, `tests/helpers/idea-postgres.cjs`, `tests/helpers/idea-rich-flow.cjs` |
| Report | `docs/idea-studio-phase-7.md` |

- The migration adds writing_idea_details and writing_idea_assets plus five RPCs for batch capture, details, references and filtered search. Owner and Pro checks, read-only row policies, checked writes and foreign keys protect the records. It preserves existing ideas, board layouts, documents, AI counters and entitlements. The legacy search RPC remains available.
- A batch uses a single transaction and stable card IDs. Retry an unconfirmed batch from the same tab. Changed details debounce for 600 ms. Done lets pending writes finish. Recovery uses account- and idea-specific session storage. Reopen the card in the same tab to review pending details. Conflicts preserve local text until a confirmed discard. Browser storage can be disabled or cleared.
- Sound stays in account-scoped IndexedDB until attached or discarded. New uploads use the existing private ai-documents bucket with the user JWT, owner-prefixed paths and a SHA-256 integrity check. Server checks cover file size, format signatures and image dimensions. These checks do not scan for malware. Downloads require an authenticated POST, matching account, trusted origin and visible asset. Text search accesses metadata only. No new public URLs, paid dependencies or AI indexing.
- Each card permits 50 asset records including hidden items. Individual uploads have a 3 MiB cap to allow multipart overhead on Vercel. A fully populated card could consume 150 MiB. Uploads and downloads count against existing Storage and bandwidth allowances. Reusing a Library item stores a pointer. Hiding a file retains storage and permits restoration. Storage and PostgreSQL have separate transactions. Interrupted uploads can leave unreferenced objects. Monitor usage and review retention before introducing any cleanup.
- No editor, analytics, extension permission, pricing, native app or AI service changes. The details bundle loads on demand and measured 6.14 kB gzipped, excluding shared chunks.

## Verification

The production build, TypeScript, scoped lint, shared motion and branding checks passed. Existing Vite chunk and import warnings remain. The selected backend modules passed 114 tests with two Starlette TestClient deprecation warnings. FastAPI tests use synthetic auth and a storage adapter. They exercised account, origin and entitlement failures, invalid links, size and type rejection, duplicate upload recovery, private downloads and changed bytes.

Seven disposable PostgreSQL suites exercised the real migration functions with synthetic owner and foreign accounts. Coverage includes atomic rollback, retry, revision conflicts, RLS, source cleanup, scope, filters and earlier board and AI controls. Production runs PostgreSQL 17. Local tests used embedded PostgreSQL 19 and a reduced Library schema.

Built Chromium workflows used fixture sessions, local HTTP adapters, real PostgreSQL and an in-memory file store. The rich capture test verified all preview options, zero writes before confirmation, a lost response after commit, retry after reload with three unique cards, details retry, saving on Done, reference and link handling, WebP display, browser MediaRecorder with a test microphone, reload recovery, audio playback readiness, tag and audio filters and unchanged manuscript revision. Targeted axe scans passed on desktop and at 390 × 844. The CI transcription check used a simulated recognition API to test explicit consent and manual copying. The walkthrough uses the browser without that fixture.

Earlier browser flows passed for capture and offline recovery, editor cursor and session integrity, Focus Mode, account switching, all six Clarity tools with fixed provider output, Mind Map, Timeline, the 20-thought Storyboard, outline creation and Canvas. The final label and download-name polish was followed by a fresh build and repeat rich capture workflow.

| Thoughts | Median full search miss, ms | Canvas load, ms | Visible card nodes | Drag frame gap p95, ms |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 4.61 | 1698 | 16 | 100 |
| 100 | 2.56 | 1742 | 28 | 83 |
| 250 | 4.57 | 2138 | 46 | 200 |
| 500 | 6.99 | 2839 | 46 | 50 |

Search includes the local driver round trip for ten warmed queries per size. Canvas timings are from a separate headless browser run on a shared machine under load. The uneven frame gaps warrant profiling in Phase 8. These measurements cannot predict hosted latency or physical device performance.

## Reproduce

Use the disposable PostgreSQL setup in the Phase 1 report, including its Node, Chromium, Playwright, axe and socket variables. Run the following sequentially from the repository root with frontend and backend dependencies installed. Never point these fixtures at a shared database.

```sh
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_clarity.py tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py tests/test_workspace_ai.py tests/test_ai_quota.py)
IDEA_SEARCH_TIMINGS=1 node tests/idea-rich.postgres.cjs
for name in clarity studio canvas storyboard timeline map
do
  node "tests/idea-$name.postgres.cjs" || exit 1
done
IDEA_RICH=1 IDEA_SCREENSHOTS="$TEMP_IDEAS/rich" node tests/idea-studio.browser.cjs
node tests/idea-studio.browser.cjs
IDEA_CLARITY=1 node tests/idea-studio.browser.cjs
IDEA_MAP=1 node tests/idea-studio.browser.cjs
IDEA_TIMELINE=1 node tests/idea-studio.browser.cjs
IDEA_STORY=1 node tests/idea-studio.browser.cjs
IDEA_CANVAS=1 node tests/idea-studio.browser.cjs
# Optional with the Playwright FFmpeg binary installed
IDEA_RICH=1 IDEA_RICH_DEMO=1 IDEA_VIDEO="$TEMP_IDEAS/video" node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

## Release checklist

After approval, confirm a recovery point, apply the additive migration before serving the new client and deploy the matching API and web bundle. Smoke-test the hosted Pro and Free gates, private upload, download, hidden files, a second account, disconnected retry, actual local speech recognition, physical touch devices and live Clarity usage. Roll back the application to the Phase 6 deployment if needed. Keep the additive schema and private objects intact to protect new writing.

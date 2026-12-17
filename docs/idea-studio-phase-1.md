# Idea Studio · Phase 1 review

This is a local review build based on UnoWord web release 24fd6a8. The production app and Supabase project have not been changed. This phase covers the searchable thought collection. There are no board layouts, document links, AI actions, new subscription plans or new runtime dependencies.

## Five-minute walkthrough

Use a Pro test account with two active projects in a non-production installation with the migration applied. The automated alternative below uses synthetic data only.

1. Open a document, type a few words, scroll down and select part of a sentence. Note the session total. Click **Ideas** beside the library icon.
2. Enter a multiline thought. Choose **Capture Thought** or press Ctrl/⌘ + Enter. Capture a second thought immediately. The default destination is Inbox. Check that the cursor returns to the input.
3. Under **Quick capture shortcut**, choose Ctrl + Alt + Shift + I or M. This opt-in binding is local to the current account and browser. It works on signed-in Pro screens using the shared studio shell. Escape closes the drawer. Try it with Focus Mode active.
4. Verify the manuscript selection, scroll position and session total. Choose **Open Idea Studio** from the drawer. Navigation uses the existing manuscript save check. The full list is also available under **Ideas → Idea Studio** and **Library → Ideas**.
5. Edit a card, check two projects, then select **Done**. Search by a project name and verify that All shows one copy. Open **Library → Projects**, select one project and choose **Open Idea Studio**. A new capture there visibly defaults to that project. Changing the destination never changes AI Context.
6. Remove both project links to return the card to Inbox. Archive it, reload, choose Archive, and restore it. No permanent delete is exposed.
7. Simulate offline mode with the list already open. Capture a thought and verify pending status before reconnecting. For conflicts, edit one thought in two open tabs, let one save first, then finish the stale edit. Compare the server card with the local text. Copy the latter into a new capture if desired, then confirm before discarding the pending version.

## Architecture and changed files

| Files | Purpose |
| --- | --- |
| `frontend/src/pages/Ideas.tsx`, `Library.tsx`, `WritingEditor.tsx` | Shared list and drawer entry points, manuscript selection bookmark and scroll restoration |
| `frontend/src/components/projects/AIProjects.tsx`, `frontend/src/components/studio/AppShell.tsx` | Project-specific launch and account-scoped shortcut host |
| `frontend/src/components/studio/IdeaStudio.tsx`, `IdeaDrawer.tsx`, `ThoughtField.tsx` | New capture, edit, search, project selection, card and dialog components |
| `frontend/src/styles/idea-studio.css` | Shared tokens, responsive drawer, motion and reduced motion |
| `frontend/src/lib/idea-studio.ts`, `writing-cache.ts` | Query pagination, pending saves, recovery and IndexedDB key-range reads |
| `backend/routers/ideas.py`, `backend/server.py`, `backend/lib/projects.py` | New private endpoints and shared RPC error handling |
| `supabase/migrations/20261217010000_idea_studio.sql` | Two tables, two supporting indexes, RLS and read/write RPCs |
| `backend/tests/test_idea_studio.py`, `tests/helpers/idea-postgres.cjs`, `tests/idea-studio.postgres.cjs`, `tests/idea-studio.browser.cjs`, `tests/studio-library-settings.browser.cjs` | New tests, disposable database fixture and updated Library request fixture |
| `docs/idea-studio-phase-1.md` | Review and verification guide |

The UI uses a native modal side drawer so the writing canvas keeps its width. Close it to resume interacting with the manuscript. The existing editor and assistant stay mounted. Native thought and search fields live in open shadow roots. This keeps their input events separate from the released extension’s document-level tracking listener. No extension permissions or code changed.

Cards contain plain text up to 20,000 characters. A thought can have up to 100 project links. Search uses literal case-insensitive text and project names with pages of 30. Search terms travel in the POST body. Existing Quick Prompt IDs, saved AI guidance, AI context resources, document records and activity remain separate.

The owner-scoped outbox persists pending operations in IndexedDB. Unsubmitted capture text uses tab session storage. Edits wait 750 ms after input and flush on Done or close. The API validates the verified account, Pro entitlement and browser origin. PostgreSQL checks access again and applies the card and links atomically. A stale revision returns a conflict. Replaying a confirmed mutation after losing a response does not insert another card. Refreshes use local invalidation, cross-tab notifications, focus and reconnect. There is no per-card polling.

## Evidence

- Frontend build, TypeScript, branding, motion token checks, scoped lint and diff whitespace checks passed. Vite reported large bundles and a mixed static/dynamic marketing import.
- 60 backend tests passed across Idea Studio, workspace and project context. FastAPI TestClient emitted deprecation warnings.
- PostgreSQL migration tests passed in an isolated local cluster using synthetic users, existing project definitions and entitlement functions, and stand-ins for Supabase Auth and entitlement rows. Verified owner isolation, direct-write denial, anonymous and expired subscription denial, foreign project rejection, rollback on invalid assignment, duplicate replay, revision conflict, multiline preservation, project-name search, archive and restore, and pagination over 33 cards.
- Browser tests used the production frontend build with Playwright routing synthetic account and workspace requests. Thought operations executed the actual SQL functions through a test adapter. FastAPI was tested separately. No live Supabase requests, private manuscripts or AI requests were used.
- Passed the capture and recovery workflow, including a deliberately lost confirmation followed by reload, offline capture, concurrent tabs and typing during a delayed save. The delayed-save test exposed an expired debounce timer. Clearing the timer before checking for an in-flight request fixed the stalled edit.
- In an active guest session of extension 0.24.4, creating, editing and searching thoughts added zero words. The editor regression run verified a nonempty selection and nonzero scroll offset in a 48-paragraph draft, unchanged session count and text, Focus Mode, shortcut, draft recovery and protected navigation. A separate account saw an empty collection.
- Targeted axe checks passed for the collection and drawer, including the Spanish dark tablet layout with reduced motion. Browser viewports included 320×800, 768×1024 and 1440×1000. Existing Ideas, Library/Settings and studio shell suites passed.
- One local Chromium run took 178 ms from the Playwright fill action through first visible card. One Chrome for Testing run with the extension took 1,280 ms. These single observations include automation and rendering. They do not isolate extension overhead or predict production latency.

## Reproduce in isolation

Install the repository’s existing frontend and backend dependencies. Use Node 24, Python with backend test dependencies and a disposable local PostgreSQL installation. The database fixture requires an empty cluster with no Supabase roles. It creates transaction-scoped roles and schemas, then rolls back or disconnects. Run these tests sequentially. Never point the fixture at a shared instance.

```bash
(cd frontend && npm run build)
(cd backend && python -m pytest -q tests/test_idea_studio.py tests/test_workspace.py tests/test_project_context.py)
TEMP_IDEAS=$(mktemp -d)
npm install --prefix "$TEMP_IDEAS" pg playwright axe-core
export IDEA_TEST_SOCKET="$TEMP_IDEAS"
export IDEA_TEST_PG_MODULE="$TEMP_IDEAS/node_modules/pg"
export PLAYWRIGHT_MODULE="$TEMP_IDEAS/node_modules/playwright"
export AXE_SCRIPT="$TEMP_IDEAS/node_modules/axe-core/axe.min.js"
export CHROMIUM_EXECUTABLE="$(command -v chromium)"
export IDEA_SCREENSHOTS="$TEMP_IDEAS/shots"
initdb -D "$TEMP_IDEAS/db" -U postgres -A trust --locale=C --encoding=UTF8
pg_ctl -D "$TEMP_IDEAS/db" -l "$TEMP_IDEAS/log" -o "-k $TEMP_IDEAS -c listen_addresses=''" start
node tests/idea-studio.postgres.cjs
node tests/idea-studio.browser.cjs
# Optional separate run with an unpacked extension in Chrome for Testing
# CHROMIUM_EXECUTABLE=/path/to/chrome IDEA_EXTENSION=1 node tests/idea-studio.browser.cjs
pg_ctl -D "$TEMP_IDEAS/db" stop
```

## Remaining validation and rollback

Live Supabase Auth, PostgREST, physical phones, screen readers and separate physical devices remain unverified. Offline capture requires a previously opened authenticated view and functioning browser storage. A cold offline launch of /ideas is outside this phase. The server keeps stored thoughts after a downgrade, but a dedicated read/export path for downgraded writers remains a release decision. Do not deploy before approval.

For a future approved release, validate the migration on a staging copy, verify recovery points and run two-account end-to-end checks. Apply the additive migration before activating the API and frontend. For rollback, restore the previous web and API build, retain both tables and browser drafts, and preserve pending writes for recovery. No data-destructive rollback is required.

# Idea Studio · Phase 8

## Release and walkthrough

Phase 7 is live at `22eeb88` via deployment `dpl_Gri4Rm2hsmPXeuqynnmRNn5RiZAc`. Supabase migration `idea_rich_capture` added two tables and five RPCs in the existing project. Production checks verified row-level security, anonymous denial, authenticated read access without direct update rights, and execute permissions for the five RPCs. The previous release remains available as a rollback. Phase 8 adds no migrations, subscriptions, permissions or new services.

- Web users can open [Idea Studio](https://unoword.app/ideas?view=studio). In Canvas, drag a card or group, pan, pinch to zoom and use the remaining finger to continue panning. Focus the stage with a card selected and press Enter to edit. Arrow keys move a selection, with Shift for a larger step. The list and the editor drawer remain available on small screens.
- On a signed-in Pro account in [UnoWord for Chrome](https://unoword.app/download), open Ideas → Capture a thought, then Save to Inbox. A confirmed save appears in Library → Ideas → Inbox when the browser returns to UnoWord. The unassigned thought is independent of prompts and writing statistics. Chrome 0.24.5 is based on the published website download. The separately developed 0.25.0 redesign remains an unpublished candidate. Update a manual installation in its existing directory and reload it to preserve extension-local history. No Chrome Web Store submission.
- On iPhone or iPad, open the existing UnoWord Expo Go preview, then Ideas → Idea Studio. Tap Capture thought. Open Ideas Inbox to see up to five recent cards. Tap Refresh recent thoughts for changes from another device. Offline submissions use the account's encrypted storage and retry with the original ID when opening Ideas or reconnecting with Ideas mounted. Full visual planning remains on the website.
- The iOS source is on the existing 0.1.1 branch `feat/ios-expo-go-0-1-1` at `cdd6f69`. The separate preview branch `preview/ios-0-1-1-89b05a6c` at `434ecc4` contains the exported bundle and a fresh Expo manifest. Deployment `dpl_EEpvsS8xoXWpDsqXC3wfSd8iB6zt` serves the SDK 58 preview. The QR resolves to `exps://unoword-ios-89b05a6c.vercel.app/manifest.json`. No App Store submission.

## Changes

- Web changes are in `frontend/src/components/studio/IdeaCanvas.tsx`, `frontend/src/lib/{idea-canvas,idea-studio,use-canvas-gestures}.ts` and `frontend/src/styles/idea-canvas.css`. Memoized cards reuse unchanged place objects. The stage caches gesture bounds with scroll and resize invalidation. Coarse pointers get larger controls. Reduced motion suppresses transitions. Returning to the app coalesces focus events without a polling loop. Layout persistence stays on drop.
- Extension changes are in `extension/background.js`, `extension/manifest.json`, `extension/popup/popup.{html,js,css}`, `extension/popup/rewards.js`, `extension/shared/i18n.js`, `extension/releases/` and `frontend/public/downloads/`. Capture accepts only the extension popup and checks the account before and after the request. Chrome session storage retains an explicitly submitted, unconfirmed card across popup closure. Retry before exiting the browser. Unsubmitted text stays in the open popup. Changing a prompt or thought no longer triggers a rewards read.
- The native branch updates `apps/mobile/README.md`, `src/core/idea-inbox.ts`, `src/features/Ideas.tsx`, `src/features/IdeaInbox.tsx`, `tests/idea-inbox.test.ts`, `tests/fixtures/preview.tsx` and `tests/native-ui.browser.cjs` beneath apps/mobile. Both clients reuse the owner-verified batch RPC. Neither requests AI or sends activity when capturing a thought.
- Regressions are covered by `tests/helpers/idea-canvas-flow.cjs`, `tests/helpers/idea-rich-flow.cjs` and `extension/tests/suggestion-modes.browser.cjs`.

## Evidence

The production build, scoped lint, motion and branding checks passed. Existing Vite chunk size and mixed import warnings remain. The six backend modules in the Phase 7 instructions passed 114 tests with two test-client warnings. Chromium covered the seven Studio flows including the editor, keyboard editing, tablet movement and zoom, voice recovery, cross-client refresh, conflict handling, 20-card storyboard, Timeline, Mind Map and six Clarity tools. Four rapid focus events after a separate database write caused one refresh. The tests verified no writes during dragging and one final write per measured drag.

| Canvas cards | Load, ms | Rendered cards | Drag, ms | Frame gap p95, ms |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 1101 | 16 | 299 | 17 |
| 100 | 1146 | 31 | 374 | 50 |
| 250 | 1558 | 39 | 351 | 17 |
| 500 | 1126 | 42 | 364 | 33 |

The prior 500-card run measured 2839 ms to load and a 50 ms frame gap. Local headless Chromium, test layouts and machine load vary. These are individual samples. There is no measured production latency guarantee.

Chrome passed 36 unit tests, worker integration and popup, rewards, progress, profile, dashboard and download browser workflows. Tests covered same-ID retry after a dropped response and popup reload, rejecting untrusted senders and account changes, Free and Pro behavior, language, offline prompts, and activity isolation. The two ZIPs use the existing manifest permissions. The manual download SHA-256 is `b64e8fab179aac3ec0c6534f73fdd31ae6fa028b97a25d5abfda5bf8b0c83eac`.

Native TypeScript checks and 36 tests passed. React Native Web rendered actual screens at 320, 390, 820 and 1180 pixels. The fixture exercised editor typing, project scope, dark mode, motion preferences, Pro capture and retrieval, and Free prompts. The iOS export succeeded. The hosted manifest, bundle hash, icon and 25 media files matched the local preview. The generated QR decoded to the expected secure Expo Go URL.

## Repeat and rollback

Follow the Phase 7 report for web and database setup, using an empty disposable local database. Use the installed Playwright and Chromium paths from those instructions. Run these extension checks from the web branch and the native checks from the native branch.

```sh
python3 tests/check-extension-release.py
node --test extension/tests/*.test.js
node extension/tests/cloud-sync.integration.cjs
for test in suggestion-modes rewards progress profile-security dashboard
do
  node "extension/tests/$test.browser.cjs" || exit 1
done
node tests/extension-download.browser.cjs
# From the iOS source checkout
cd apps/mobile
npm run editor:build && npm run typecheck && npm test
node tests/native-ui.browser.cjs
```

The fixtures use synthetic sessions and controlled HTTP adapters. Live signed-in writes, a real Pro AI charge, hosted uploads, device speech recognition, hardware accessibility and synchronization across physical devices remain unverified. Test those with a dedicated account. Restore Phase 7 on Vercel if required, leaving database records and Storage intact. The prior Expo preview deployment is `dpl_C1Dt5siDGMzmFDEj5Kp8gjDwD7fn`. Preserve users' pending captures when switching builds.

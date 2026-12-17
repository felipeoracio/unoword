import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Download, FileText, LifeBuoy, ShieldCheck } from "lucide-react";
import extensionPopup from "@/assets/marketing/extension-popup.webp";
import Brand from "@/components/marketing/Brand";
import { LEGACY_ORIGINS } from "@/lib/domain-recovery";
import "@/styles/marketing.css";
import "@/styles/account.css";

const resources = [
  ["download", "Chrome extension", Download],
  ["support", "Support", LifeBuoy],
  ["privacy", "Privacy & data", ShieldCheck],
  ["terms", "Terms of service", FileText],
] as const;

export default function Information({
  kind,
}: {
  kind: "privacy" | "terms" | "support" | "download" | "not-found";
}) {
  return (
    <div className={`uw-site uw-info-page${kind === "download" ? " uw-extension-download" : ""}`}>
      <header className="uw-account-header uw-container">
        <Brand />
        <Link className="uw-text-link" to="/">
          <ArrowLeft size={15} /> Back to UnoWord
        </Link>
      </header>
      <div className="uw-info-layout">
        <aside>
          <nav aria-label="UnoWord resources">
            {resources.map(([id, label, Icon]) => (
              <Link key={id} to={`/${id}`} aria-current={kind === id ? "page" : undefined}>
                <Icon size={18} aria-hidden="true" />{label}
              </Link>
            ))}
          </nav>
          {kind === "download" && (
            <img src={extensionPopup} alt="UnoWord extension with the Start Session and Quick Prompt controls" width="430" height="510" />
          )}
        </aside>
        <main className="uw-info-content">
          {kind === "download" ? (
            <>
              <p className="uw-eyebrow">YOUR WRITING COMPANION · FREE DOWNLOAD</p>
              <h1>UnoWord for Chrome</h1>
              <p>Track typed words, set daily goals, build writing habits, and find your next idea with Quick Prompts in supported Chrome editors.</p>
              <a href="/downloads/unoword-extension.zip" download className="uw-button">
                <Download size={18} aria-hidden="true" /> Download UnoWord ZIP
              </a>
              <p className="uw-info-note">Manual installation for desktop Chrome. Follow the steps below after downloading.</p>
              <h2>Install in a few steps</h2>
              <ol>
                <li><strong>Download and unzip.</strong> Extract the ZIP to a folder you can keep on your computer.</li>
                <li><strong>Open Chrome’s extensions page.</strong> Enter <code>chrome://extensions</code> in Chrome’s address bar and turn on <strong>Developer mode</strong>.</li>
                <li><strong>Load UnoWord.</strong> Click <strong>Load unpacked</strong> and select the extracted <strong>unoword</strong> folder that contains <code>manifest.json</code>.</li>
                <li><strong>Make it easy to reach.</strong> Use Chrome’s extensions menu to pin UnoWord. Open it, choose your language, and start a writing session.</li>
              </ol>
              <h2>Where it works</h2>
              <p>Use UnoWord in supported text fields, textareas, and contenteditable editors. Pasted words stay separate from typed progress. Chrome internal pages, the Chrome Web Store, and Google Docs’ canvas-based document editor are not supported.</p>
              <p>The extension’s Quick Prompts and basic tracking are free. The built-in web editor and personalized AI guidance require UnoWord Pro. On phones and tablets, use the <Link to="/editor">web editor</Link>.</p>
              <h2>Keeping UnoWord up to date</h2>
              <p>Keep the extracted folder in place: Chrome loads the extension from it. To update this manual installation, download the latest ZIP, replace the extracted files, then click <strong>Reload</strong> for UnoWord on <code>chrome://extensions</code>.</p>
              <p>Managed browsers can restrict manual installations. If <strong>Load unpacked</strong> is unavailable, check with your browser administrator.</p>
              <p>Need help? Visit <Link to="/support">Support</Link> or read our <Link to="/privacy">Privacy Policy</Link>.</p>
            </>
          ) : kind === "privacy" ? (
            <>
              <p className="uw-eyebrow">YOUR WRITING, WITH CONTEXT</p>
              <h1>Privacy &amp; data</h1>
              <p>
                This page describes the current UnoWord implementation. It does
                not promise that data never leaves your device: cloud
                personalization works with information you choose to share.
              </p>
              <h2>Local writing sessions</h2>
              <p>
                The Chrome extension stores session counts, recent history, goals,
                and preferences in Chrome’s local extension storage. While a
                session is active, content scripts observe input in supported
                editors and reconcile typed and pasted text separately. Temporary
                text buffers help calculate changes. The extension is not a
                browsing-history recorder.
              </p>
              <h2>Account and cloud features</h2>
              <p>
                Supabase manages authentication. The app uses secure, HTTP-only
                session cookies; it does not store passwords in extension local
                storage. Your account ID associates your profile, saved ideas,
                documents, website sources, and writing memory with your account.
                User-scoped API requests and database row-level security limit
                access to account data.
              </p>
              <p>
                When Google sign-in is enabled and you choose it, Google and
                Supabase process your sign-in and basic profile information,
                including your email address. Your Google password stays with
                Google. This sign-in flow does not request access to Gmail,
                Google Drive, or your writing documents.
              </p>
              <h2>Synced progress and streaks</h2><p>When you are signed in, new sessions synchronize activity metadata: timestamps, typed and pasted word counts, duration, and stable session identifiers. This metadata combines with editor activity for your account’s writing streak. Writing text is not part of progress synchronization. Offline metadata stays queued on this device. Older, unassigned local history is uploaded only when you choose “Sync this device’s writing history.”</p><p>Free accounts see a maximum seven-day streak and recent activity. Recording continues beyond Day 7; verified paid access reveals the full qualifying current streak and available synced history. Subscription changes never delete your records. Historical days absent from both local and cloud records cannot be reconstructed.</p>
              <h2>Your writing workspace</h2>
              <p>
                The web editor saves documents to your authenticated account and
                keeps account-specific offline copies in this browser’s IndexedDB.
                The static editor shell may be cached to let you reopen it
                offline; authentication and private API responses are not stored
                in that cache. Offline copies remain on this device until browser
                site data is cleared. Use a trusted browser profile for private
                writing. Trashed writing documents remain recoverable in Trash.
              </p>
              <p>
                Editor writing statistics synchronize as counts and timings,
                separate from document text. The Chrome extension reuses those
                records without counting editor typing twice. Sharing the current
                draft with AI requires a request-specific choice; using a document
                for future AI personalization is a separate opt-in setting.
              </p>
              <h2>AI personalization</h2>
              <p>
                When you request Pro AI suggestions, the app builds bounded
                context from your saved profile, themes, and relevant available
                knowledge. That context is sent to the configured AI service
                (currently OpenAI). Document and website processing can also use
                AI summaries and embeddings. AI providers and Supabase process the
                data needed for these services under their own policies.
              </p>
              <h2>Billing data</h2>
              <p>
                Stripe hosts checkout and subscription management and processes
                payment details. UnoWord stores Stripe customer and subscription
                identifiers, subscription status, trial eligibility, and billing
                period dates to manage access. Card details are entered on
                Stripe’s pages.
              </p>
              <h2>Website analytics</h2>
              <p>
                UnoWord uses Google Analytics 4 on public website pages to
                understand page visits and general browser and device information.
                Google Analytics uses analytics cookies. Our integration sends
                fixed public page names and paths, excluding query strings and
                fragments. It does not send document text or titles, email
                addresses, account IDs, or authentication tokens. Editor, account,
                billing-return, and admin pages are excluded. Tracking is disabled
                when your browser signals Do Not Track or Global Privacy Control.
                Browser extensions or tracking protection may also block analytics.
              </p>
              <h2>Your choices</h2>
              <p>
                You can edit your Writing Profile, choose whether to save writing
                to memory, and manage documents and website references in the
                Library. Disabled or deleted sources are excluded from automatic
                suggestion context; deleting a source removes its stored file and
                derived index through the application. Saved suggestions may still
                contain wording generated earlier. Local session data can be
                managed through the extension.
              </p>
              <h2>Current limits and support</h2>
              <p>
                Landing-page AI examples are static demonstrations and do not call
                paid AI services. This notice does not specify a legal
                retention schedule or additional regulatory guarantees. Formal
                legal terms and privacy contact details still require publication
                by the product owner. For verified project help, use{" "}
                <Link to="/support">Support</Link>.
              </p>
            </>
          ) : kind === "terms" ? (
            <>
              <p className="uw-eyebrow">CLEAR EXPECTATIONS</p>
              <h1>Terms of service</h1>
              <p className="uw-info-note">
                Formal Terms of Service have not yet been published by the product
                owner. This page does not create payment, refund, service-level,
                or legal promises.
              </p>
              <h2>Current availability</h2>
              <p>
                UnoWord has Free features and account-controlled Pro
                capabilities. Pro costs $20 USD monthly after a 7-day free trial
                for eligible accounts. A payment method is required; cancel before
                your trial ends to avoid a charge. Checkout remains unavailable
                until configured. Creating a Free account or downloading the
                extension does not purchase a subscription.
              </p>
              <h2>Developer release</h2>
              <p>
                The available extension download is a developer release installed
                through Chrome’s “Load unpacked” workflow. Managed browsers may
                prevent installation, and updates require manually replacing the
                release. There is no verified Chrome Web Store listing configured
                at present.
              </p>
              <h2 id="lifetime-purchases">Existing lifetime purchases</h2>
              <p>
                The lifetime offer is closed to new purchases. Existing verified
                purchases retain their applicable Pro access, AI allowances and
                fair-use terms. The published 14-day full-refund window from the
                verified payment date continues to apply to eligible purchases.{" "}
                <Link to="/account?offer=lifetime">
                  Manage an existing lifetime purchase and refund options
                </Link>
                .
              </p>
              <h2>AI and editor support</h2>
              <p>
                AI suggestions are generated ideas and can be inaccurate; review
                them before use. Upload material you are permitted to share.
                Tracking works in supported text inputs and editors; Google Docs’
                canvas-based main editor is not supported.
              </p>
              <p>
                <Link to="/privacy">Read the current data-handling notice</Link>{" "}
                or <Link to="/support">get project help</Link>.
              </p>
            </>
          ) : kind === "support" ? (
            <>
              <p className="uw-eyebrow">A LITTLE HELP TO KEEP YOU GOING</p>
              <h1>Let’s get you writing.</h1>
              <p>
                Installation help and a few things to know about the current
                release.
              </p>
              <h2>Install the Chrome extension</h2>
              <a
                href="/downloads/unoword-extension.zip"
                download
                className="uw-button"
              >
                <Download size={17} /> Download UnoWord
              </a>
              <ol>
                <li>Unzip the download.</li>
                <li>
                  Open <code>chrome://extensions</code>, then turn on Developer
                  mode.
                </li>
                <li>
                  Choose <strong>Load unpacked</strong> and select the extracted{" "}
                  <strong>unoword</strong> folder.
                </li>
                <li>
                  Pin the extension. Open UnoWord, choose your language, and
                  start a writing session.
                </li>
                <li>
                  Use Settings → Account &amp; Security to sign in. Pro
                  capabilities require an eligible server-managed account.
                </li>
              </ol>
              <p>
                If your organization blocks developer extensions, use a browser
                that permits this installation method or contact its
                administrator. Developer release updates must be installed
                manually.
              </p>
              <h2>Which editors work?</h2>
              <p>
                UnoWord tracks active sessions in supported text fields,
                textareas, and contenteditable editors. Pasted words are recorded
                separately from typed progress. Chrome internal pages and the
                Chrome Web Store do not allow the extension. Google Docs’
                canvas-based main document editor is not currently supported.
              </p>
              <h2>Plans and account recovery</h2>
              <p>
                If writing saved offline on the previous website is missing here,
                open its recovery workspace on the same browser and device. Sign in
                to the same account, then synchronize or export those drafts.
                Browser-local drafts stay on their original website until saved.
              </p>
              <ul>
                <li><a href={LEGACY_ORIGINS[0] + "/editor?domain_recovery=1"}>Recover drafts from the previous Vercel address</a></li>
                <li><a href={LEGACY_ORIGINS[1] + "/editor?domain_recovery=1"}>Recover drafts from the previous www address</a></li>
              </ul>
              <p>
                Sign in to your account to start Pro through Stripe Checkout or
                manage a Stripe subscription. You can update payment details and
                schedule cancellation in the billing portal. Checkout is
                unavailable until billing is configured. Email changes and
                password recovery require the administrator’s completed Supabase
                email configuration; the app reports when this setup is missing.
                Existing password sign-in is available. When enabled, Continue
                with Google opens Google’s sign-in through Supabase. From the
                extension, finish sign-in on the website and reopen the popup to
                refresh your account. Signing in does not start a subscription.
              </p>
              <Link
                className="uw-button uw-button-outline"
                to="/account?mode=signin"
              >
                Go to your account
                <ArrowRight size={16} />
              </Link>
              <h2>Report an issue</h2>
              <p>
                The existing project’s{" "}
                <a
                  href="https://github.com/felipeoracio/unoword/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub issues page
                </a>{" "}
                is the verified support destination. Do not post passwords,
                session cookies, private documents, or API keys. A GitHub account
                may be required.
              </p>
            </>
          ) : (
            <>
              <p className="uw-eyebrow">A NEW DIRECTION</p>
              <h1>This page hasn’t been written yet.</h1>
              <p>Head back to UnoWord and find your next idea.</p>
              <Link className="uw-button" to="/">
                Back to UnoWord
                <ArrowRight size={17} />
              </Link>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

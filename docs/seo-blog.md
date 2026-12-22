# UnoWord SEO and blog

## Positioning and keyword plan

UnoWord is a writing habit tracker and writing companion, not an AI text
generator. Keep the landing page focused on the product's actual strengths:
daily writing goals, typed-word and session tracking, prompts, guidance, and
the writer's own voice. Do not keyword-stuff, promise guaranteed rankings, or
claim support in unsupported editors.

The English-language launch map below is a set of **search-intent hypotheses**;
Ahrefs paid keyword metrics were unavailable on December 21, 2026. Search
volume, ranking difficulty, and expected traffic are not verified.

| Search intent | Primary phrase | Best destination |
| --- | --- | --- |
| Find a writing productivity tool | writing habit tracker | Homepage |
| Track writing progress | writing tracker, daily writing goals, word count tracker | Existing homepage features; separate product page only when enough distinct copy exists |
| Build a consistent practice | how to build a writing habit | Original blog article |
| Get past a blank page | what to write when you have nothing to say | Existing Substack resource; expand into a different original onsite piece when ready |
| Find ideas | daily writing prompts | Original blog article with practical prompts |
| Restart a draft | how to overcome writer's block, how to write consistently | Original blog articles with distinct reader intent |
| Keep one's own writing voice | how to use AI for writing ideas without losing your voice | Original guidance-first article |

For the updated, page-specific December 22 keyword map and research sources, see [the current keyword map](seo-keyword-map-2026-12-22.md).

Start with the product homepage and the blog directory. The directory now contains two complete native republications of approved UnoWord newsletter articles. The original wording, dates, headings, lists and verified clean source references are preserved; email chrome, recipient tracking tokens, duplicate layout pull quotes and historical GIFs are excluded. The native pages have self-referencing canonical URLs. The original Substack versions were not modified; search engines may choose between duplicates, and the owner can decide whether to adjust canonical settings on those versions separately.

## Publishing an original article on the native blog

1. Write and review the original article. Keep unpublished drafts outside
   `frontend/src/lib/blog-posts.ts`; this file is bundled publicly.
2. Add the approved post to `PUBLISHED_POSTS` in
   `frontend/src/lib/blog-posts.ts`. Fields: stable lowercase hyphenated slug,
   title, unique plain-text description, category, actual author name and
   author type, original publication date in YYYY-MM-DD format, optional
   modified date and source URL, and structured blocks (paragraphs, semantic
   headings, lists, or a preformatted writing prompt). Inline text supports
   emphasis and verified clean public HTTPS links without raw HTML.
   Use the author's real approved name; do not invent attribution or dates.
3. Build with `cd frontend && npm run build` (or the repository's usual Yarn
   build). The post appears automatically in the listing, at `/blog/<slug>`,
   in static HTML, and in the sitemap. The matching canonical, social metadata,
   and BlogPosting structured data are generated from the same manifest.
4. Check the actual HTML, browser layout, internal links, mobile viewport,
   and canonical page. Open a review PR; do not deploy drafts.
5. After an approved production deployment, verify crawlability at
   `https://unoword.app/sitemap.xml` and use Google Search Console to inspect
   the canonical pages. A sitemap and metadata are not guarantees of indexing
   or search rank.

The homepage, privacy/support pages, and blog are prerendered, with an explicit
noindex shell for private and other SPA routes. Vercel rewrites route approved
blog pages to their own static documents. Preview builds remain noindex, nofollow.
The public analytics allowlist includes only known public blog paths and titles,
never unknown slugs, private URLs, draft text, or query strings. No new tracking
provider was added.

## Verification

- `npm run build` in frontend
- `node --test tests/domain-migration.test.cjs tests/blog-seo.test.cjs` from repo root
- `node tests/blog-seo.browser.cjs` from repo root (install tests dependencies
  and supply CHROMIUM_EXECUTABLE if using a system Chromium)

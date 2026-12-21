import { BLOG_DESCRIPTION, BLOG_POSTS, BLOG_TITLE, blogPath, type BlogPost } from "./blog-content";

export const LANDING_TITLE =
  "Writing Habit Tracker & Writing Companion | UnoWord";
export const LANDING_DESCRIPTION =
  "Build a daily writing habit with UnoWord. Track word counts, set writing goals, discover writing prompts, and get AI guidance without losing your voice.";

type Metadata = { title: string; description: string; index: boolean; type: "website" | "article"; article?: BlogPost };
const page = (title: string, description: string, index = true): Metadata => ({ title, description, index, type: "website" });

const publicPages: Record<string, Metadata> = {
  "/": page(LANDING_TITLE, LANDING_DESCRIPTION),
  "/privacy": page("Privacy & data — UnoWord", "Privacy and data practices for UnoWord writing, accounts, and cloud features."),
  "/terms": page("Terms of service — UnoWord", "Terms of service for UnoWord writing and subscription features.", false),
  "/support": page("Support — UnoWord", "Installation, account help, and recovery of offline writing for UnoWord."),
  "/blog": page(BLOG_TITLE, BLOG_DESCRIPTION),
  ...Object.fromEntries(BLOG_POSTS.map(post => [blogPath(post.slug), {
    title: `${post.title} | UnoWord Blog`, description: post.description, index: true, type: "article", article: post,
  } satisfies Metadata])),
};
const privateTitles: Record<string, string> = {
  "/account": "Your account — UnoWord",
  "/app": "Your writing studio — UnoWord",
  "/ideas": "Writing ideas — UnoWord",
  "/progress": "Writing progress — UnoWord",
  "/account/security": "Account & Security — UnoWord",
  "/editor": "Your writing space — UnoWord",
  "/projects": "Your projects — UnoWord",
  "/library": "Your library — UnoWord",
  "/settings": "Settings — UnoWord",
  "/rewards": "Writing rewards — UnoWord",
};
export const PRERENDER_PATHS = Object.keys(publicPages);
export const INDEXABLE_PATHS = PRERENDER_PATHS.filter(path => publicPages[path].index);
export function metadataFor(pathname: string): Metadata {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (Object.hasOwn(publicPages, path)) return publicPages[path];
  const title = Object.hasOwn(privateTitles, path) ? privateTitles[path]
    : path.startsWith("/admin") ? "Admin — UnoWord" : "Page not found — UnoWord";
  return page(title, "Your personal UnoWord writing companion.", false);
}

export function structuredData(pathname: string, site: string) {
  const metadata = metadataFor(pathname);
  const url = new URL(pathname, site).href;
  if (pathname === "/") return {
    "@context": "https://schema.org", "@type": "SoftwareApplication", name: "UnoWord",
    applicationCategory: "ProductivityApplication", operatingSystem: "Web, Chrome", url,
    description: metadata.description,
  };
  if (pathname === "/blog") return {
    "@context": "https://schema.org", "@type": "Blog", name: "UnoWord Blog", url,
    description: metadata.description, publisher: { "@type": "Organization", name: "UnoWord", url: site },
  };
  const post = metadata.article;
  if (post) return {
    "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title,
    description: post.description, datePublished: post.datePublished, dateModified: post.dateModified ?? post.datePublished,
    author: { "@type": post.authorType, name: post.author }, publisher: { "@type": "Organization", name: "UnoWord", url: site },
    mainEntityOfPage: url,
  };
  return null;
}

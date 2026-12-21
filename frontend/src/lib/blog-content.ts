// Public editorial content. Drafts must remain outside this public manifest.
import { PUBLISHED_POSTS } from "./blog-posts";

export type BlogInline = string | { text: string; emphasis?: "strong" | "em" | "strong-em"; href?: string };
export type BlogBlock =
  | { kind: "paragraph"; content: readonly BlogInline[] }
  | { kind: "heading"; level: 2 | 3 | 4; text: string }
  | { kind: "list"; items: readonly (readonly BlogInline[])[] }
  | { kind: "prompt"; text: string };
export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  category: string;
  datePublished: string;
  dateModified?: string;
  author: string;
  authorType: "Person" | "Organization";
  sourceUrl?: string;
  blocks: readonly BlogBlock[];
};

// The build emits an accessible HTML page, canonical metadata and sitemap entry
// for every approved post. No drafts or raw HTML belong in this manifest.
export const BLOG_POSTS: readonly BlogPost[] = PUBLISHED_POSTS;
function approvedUrl(href: string) {
  return (href.startsWith("/") && !href.startsWith("//")) || (href.startsWith("https://") && !/link\.sbstck\.com|utm_|[?&]r=|unsubscribe/i.test(href));
}
function validInline(content: readonly BlogInline[]) {
  return content.map(part => typeof part === "string" ? part : part.text).join("").trim().length > 0 &&
    content.every(part => typeof part === "string" || !part.href || approvedUrl(part.href));
}
export function validateBlogPosts(posts: readonly BlogPost[]) {
  const seen = new Set<string>();
  for (const post of posts) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || seen.has(post.slug))
      throw new Error(`Invalid or duplicate blog slug: ${post.slug}`);
    seen.add(post.slug);
    const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!post.title.trim() || !post.description.trim() || !post.author.trim() || !post.category.trim()
      || !validDate(post.datePublished) || (post.dateModified && !validDate(post.dateModified))
      || (post.sourceUrl && !approvedUrl(post.sourceUrl))
      || !post.blocks.length || post.blocks.some(block => block.kind === "paragraph" ? !validInline(block.content)
        : block.kind === "list" ? !block.items.length || block.items.some(item => !validInline(item)) : !block.text.trim()))
      throw new Error(`Incomplete published article: ${post.slug}`);
  }
}

export const BLOG_TITLE = "Writing Habits, Prompts & Writing Tips | UnoWord Blog";
export const BLOG_DESCRIPTION = "Explore practical writing tips, daily writing prompts, and ways to build a consistent writing habit while keeping your own voice.";
export const blogPath = (slug: string) => `/blog/${slug}`;
export const findBlogPost = (slug: string) => BLOG_POSTS.find(post => post.slug === slug);

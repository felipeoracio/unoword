// Public editorial content. Drafts must remain outside this public manifest.
export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  category: string;
  datePublished: string;
  dateModified?: string;
  author: string;
  sections: readonly { heading: string; paragraphs: readonly string[] }[];
};

// Add approved, original articles here. The build emits an accessible HTML page,
// canonical metadata and sitemap entry for every post in this manifest.
export const BLOG_POSTS: readonly BlogPost[] = [];
export function validateBlogPosts(posts: readonly BlogPost[]) {
  const seen = new Set<string>();
  for (const post of posts) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || seen.has(post.slug))
      throw new Error(`Invalid or duplicate blog slug: ${post.slug}`);
    seen.add(post.slug);
    if (!post.title.trim() || !post.description.trim() || !post.author.trim() || !post.category.trim()
      || !/^\d{4}-\d{2}-\d{2}$/.test(post.datePublished) || Number.isNaN(Date.parse(post.datePublished))
      || !post.sections.length || post.sections.some(section => !section.heading.trim() || !section.paragraphs.length || section.paragraphs.some(paragraph => !paragraph.trim())))
      throw new Error(`Incomplete published article: ${post.slug}`);
  }
}


export const BLOG_RESOURCES = [
  {
    title: "How to Build a Writing Habit Through Paradigm Shifting",
    description: "Four simple principles to change your mindset, start small, set reachable goals, and build consistency.",
    category: "Writing habits",
    url: "https://unoword.substack.com/p/build-writing-habits-paradigm-shift",
  },
  {
    title: "What to Write When You Have Nothing to Say",
    description: "Four ways to find your next writing prompt, including freewriting and coaching-style AI prompts.",
    category: "Writing ideas",
    url: "https://unoword.substack.com/p/what-to-write-when-you-have-nothing-to-say",
  },
] as const;

export const BLOG_TITLE = "Writing Habits, Prompts & Writing Tips | UnoWord Blog";
export const BLOG_DESCRIPTION = "Explore practical writing tips, daily writing prompts, and ways to build a consistent writing habit while keeping your own voice.";
export const blogPath = (slug: string) => `/blog/${slug}`;
export const findBlogPost = (slug: string) => BLOG_POSTS.find(post => post.slug === slug);

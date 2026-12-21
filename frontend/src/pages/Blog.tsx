import { Fragment, useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Brand from "@/components/marketing/Brand";
import { StudioCard, StudioContainer, StudioLink } from "@/components/studio/StudioPrimitives";
import { BLOG_POSTS, blogPath, findBlogPost, type BlogInline, type BlogBlock } from "@/lib/blog-content";
import { FREE_START } from "@/lib/product";
import "@/styles/marketing.css";
import "@/styles/landing.css";
import "@/styles/blog.css";

function Inline({ content }: { content: readonly BlogInline[] }) {
  return <>{content.map((part, i) => {
    if (typeof part === "string") return <Fragment key={i}>{part}</Fragment>;
    let text: ReactNode = part.text;
    if (part.emphasis === "strong" || part.emphasis === "strong-em") text = <strong>{text}</strong>;
    if (part.emphasis === "em" || part.emphasis === "strong-em") text = <em>{text}</em>;
    if (part.href) text = part.href.startsWith("/") ? <Link to={part.href}>{text}</Link> : <a href={part.href}>{text}</a>;
    return <Fragment key={i}>{text}</Fragment>;
  })}</>;
}
function ArticleBlock({ block }: { block: BlogBlock }) {
  switch (block.kind) {
    case "paragraph": return <p><Inline content={block.content} /></p>;
    case "heading": {
      const Heading = (`h${block.level}` as "h2" | "h3" | "h4");
      return <Heading>{block.text}</Heading>;
    }
    case "list": return <ul>{block.items.map((item, index) => <li key={index}><Inline content={item} /></li>)}</ul>;
    case "prompt": return <div className="uw-blog-prompt"><pre><code>{block.text}</code></pre></div>;
  }
}
function dateLabel(date: string) {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export default function Blog() {
  const { slug } = useParams();
  const post = slug ? findBlogPost(slug) : undefined;
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [slug]);
  return (
    <div className="uw-site lp-site uw-blog" data-studio-theme="light">
      <a className="uw-studio-skip lp-skip" href="#main">Skip to content</a>
      <header className="lp-header">
        <StudioContainer className="lp-header-inner">
          <Brand />
          <nav className="uw-blog-nav" aria-label="Main navigation">
            <Link to="/">Home</Link>
            <Link to="/blog" aria-current={!slug ? "page" : undefined}>Blog</Link>
            <StudioLink className="lp-header-cta" to={FREE_START}>Start writing free</StudioLink>
          </nav>
        </StudioContainer>
      </header>
      <main id="main" tabIndex={-1}>
        {slug ? (
          <StudioContainer className="uw-blog-article">
            <Link className="lp-text-link" to="/blog"><ArrowLeft size={16} aria-hidden="true" /> All articles</Link>
            {post ? (
              <article>
                <header>
                  <p className="uw-studio-eyebrow">{post.category}</p>
                  <h1>{post.title}</h1>
                  <p className="uw-blog-intro">{post.description}</p>
                  <p className="uw-blog-byline">{post.author} · <time dateTime={post.datePublished}>{dateLabel(post.datePublished)}</time></p>
                </header>
                <div className="uw-blog-body">{post.blocks.map((block, index) => <ArticleBlock key={index} block={block} />)}</div>
                {post.sourceUrl && <aside className="uw-blog-source">Originally published in the UnoWord newsletter. References to comments are from the <a href={post.sourceUrl}>original edition</a>.</aside>}
                <nav className="uw-blog-related" aria-label="More articles">
                  {BLOG_POSTS.filter(item => item.slug !== post.slug).map(item => <Link key={item.slug} to={blogPath(item.slug)} className="lp-text-link">{item.title} <ArrowRight size={16} aria-hidden="true" /></Link>)}
                </nav>
              </article>
            ) : (
              <article><h1>Article not found</h1><p>Discover more writing resources on the blog.</p></article>
            )}
          </StudioContainer>
        ) : (
          <StudioContainer className="uw-blog-index">
            <header className="uw-blog-intro-block">
              <p className="uw-studio-eyebrow">THE UnoWord BLOG</p>
              <h1>Build a writing habit, one word at a time.</h1>
              <p className="uw-blog-intro">Explore writing tips, prompts and practical ways to write consistently, overcome writer’s block, and make progress on your own ideas.</p>
            </header>
            <section aria-labelledby="blog-latest"><h2 id="blog-latest">Latest articles</h2>
              <div className="uw-blog-grid">{BLOG_POSTS.map(post => (
                <StudioCard className="uw-blog-card" key={post.slug}>
                  <p className="uw-studio-eyebrow">{post.category}</p>
                  <h3><Link to={blogPath(post.slug)}>{post.title}</Link></h3>
                  <p>{post.description}</p>
                  <time className="uw-blog-card-date" dateTime={post.datePublished}>{dateLabel(post.datePublished)}</time>
                  <Link className="lp-text-link" to={blogPath(post.slug)} aria-label={`Read ${post.title}`}>Read article <ArrowRight size={16} aria-hidden="true" /></Link>
                </StudioCard>
              ))}</div>
            </section>
          </StudioContainer>
        )}
        <section className="uw-blog-cta">
          <StudioContainer><h2>Make room for your writing.</h2><p>Set a daily goal, discover prompts, and track your progress with UnoWord.</p>
            <StudioLink to={FREE_START}>Start writing free <ArrowRight size={16} aria-hidden="true" /></StudioLink>
          </StudioContainer>
        </section>
      </main>
      <footer className="lp-footer">
        <StudioContainer>
          <div><Brand /><p>Your words. Your voice. Your story.</p></div>
          <nav aria-label="Footer navigation">
            <Link to="/">Home</Link><Link to="/blog">Blog</Link>
            <Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Service</Link><Link to="/support">Contact &amp; Support</Link>
          </nav>
        </StudioContainer>
      </footer>
    </div>
  );
}

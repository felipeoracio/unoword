import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Brand from "@/components/marketing/Brand";
import { StudioCard, StudioContainer, StudioLink } from "@/components/studio/StudioPrimitives";
import { BLOG_POSTS, BLOG_RESOURCES, blogPath, findBlogPost } from "@/lib/blog-content";
import { FREE_START } from "@/lib/product";
import "@/styles/marketing.css";
import "@/styles/landing.css";
import "@/styles/blog.css";

export default function Blog() {
  const { slug } = useParams();
  const post = slug ? findBlogPost(slug) : undefined;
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
            <Link className="lp-text-link" to="/blog"><ArrowLeft size={16} aria-hidden="true" /> All writing resources</Link>
            {post ? (
              <article>
                <header>
                  <p className="uw-studio-eyebrow">{post.category}</p>
                  <h1>{post.title}</h1>
                  <p className="uw-blog-intro">{post.description}</p>
                  <p className="uw-blog-byline">{post.author} · <time dateTime={post.datePublished}>{new Date(post.datePublished + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time></p>
                </header>
                {post.sections.map(section => (
                  <section key={section.heading}>
                    <h2>{section.heading}</h2>
                    {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                  </section>
                ))}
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
            {BLOG_POSTS.length > 0 && (
              <section aria-labelledby="blog-latest"><h2 id="blog-latest">Latest articles</h2>
                <div className="uw-blog-grid">{BLOG_POSTS.map(post => (
                  <StudioCard className="uw-blog-card" key={post.slug}>
                    <p className="uw-studio-eyebrow">{post.category}</p>
                    <h3>{post.title}</h3><p>{post.description}</p>
                    <Link className="lp-text-link" to={blogPath(post.slug)}>Read article <ArrowRight size={16} aria-hidden="true" /></Link>
                  </StudioCard>
                ))}</div>
              </section>
            )}
            <section aria-labelledby="blog-resources">
              <h2 id="blog-resources">From the UnoWord newsletter</h2>
              <p>Read previously published articles on Substack.</p>
              <div className="uw-blog-grid">{BLOG_RESOURCES.map(resource => (
                <StudioCard className="uw-blog-card" key={resource.url}>
                  <p className="uw-studio-eyebrow">{resource.category}</p>
                  <h3>{resource.title}</h3><p>{resource.description}</p>
                  <a className="lp-text-link" href={resource.url} aria-label={`Read ${resource.title} on Substack`}>Read on Substack <ArrowRight size={16} aria-hidden="true" /></a>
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

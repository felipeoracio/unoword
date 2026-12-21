import Information from "./pages/Information";
import { StrictMode, Suspense } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { BLOG_POSTS, validateBlogPosts } from "./lib/blog-content";
validateBlogPosts(BLOG_POSTS);
export { metadataFor, structuredData, PRERENDER_PATHS, INDEXABLE_PATHS } from "./lib/public-metadata";

// Build-time public HTML only: no session, model, or private API is involved.
export function renderPublic(path: string) {
  if (path === "/privacy" || path === "/terms" || path === "/support") {
    const kind = path.slice(1) as "privacy" | "terms" | "support";
    return renderToString(<StaticRouter location={path}><Suspense><Information kind={kind} /></Suspense></StaticRouter>);
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToString(
    <StrictMode>
      <QueryClientProvider client={client}>
        <StaticRouter location={path}><App /></StaticRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}

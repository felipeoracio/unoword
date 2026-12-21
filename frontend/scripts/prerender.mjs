import { readFile, writeFile, mkdir } from "node:fs/promises";
import { renderPublic, metadataFor, structuredData, PRERENDER_PATHS, INDEXABLE_PATHS }
  from "../node_modules/.tmp/marketing-ssr/entry-marketing.js";

const dist = new URL("../dist/", import.meta.url);
const html = await readFile(new URL("index.html", dist), "utf8");
const site = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (!site) throw new Error("A canonical site URL is required for public metadata");
const preview = /data-deployment-policy="preview"/.test(html);
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const setMeta = (markup, key, value) => markup.replace(new RegExp(`(<meta\\s+(?:property|name)="${key}"\\s+content=")[^"]*"`, "g"), (_, prefix) => prefix + escape(value) + '"');
function pageHtml(path, body, fallback = false) {
  const metadata = metadataFor(path);
  const canonical = fallback ? site : new URL(path, site).href;
  const robots = preview || fallback || !metadata.index ? "noindex, nofollow" : "index, follow";
  let output = html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escape(metadata.title)}</title>`)
    .replace(/(<link rel="canonical" href=")[^"]+"/, (_, prefix) => prefix + escape(canonical) + '"');
  for (const key of ["description", "og:description", "twitter:description"]) output = setMeta(output, key, metadata.description);
  for (const key of ["og:title", "twitter:title", "og:image:alt"]) output = setMeta(output, key, metadata.title);
  output = setMeta(setMeta(setMeta(output, "og:url", canonical), "og:type", metadata.type), "robots", robots);
  const data = fallback ? null : structuredData(path, site);
  output = output.replace(/<script id="public-structured-data" type="application\/ld\+json">[\s\S]*?<\/script>/, () => data
    ? `<script id="public-structured-data" type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>` : "");
  return body ? output.replace('<div id="root"></div>', () => `<div id="root" data-prerendered="true" data-prerendered-path="${escape(path)}">${body}</div>`) : output;
}

await writeFile(new URL("app-shell.html", dist), pageHtml("/app", "", true));
for (const path of PRERENDER_PATHS) {
  // Public routes must be safe filesystem segments. No draft/unknown article paths are emitted.
  if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(path)) throw new Error(`Invalid public route: ${path}`);
  const target = new URL(path === "/" ? "./" : path.slice(1) + "/", dist);
  await mkdir(target, { recursive: true });
  await writeFile(new URL("index.html", target), pageHtml(path, renderPublic(path)));
}
console.log(`Prerendered ${PRERENDER_PATHS.length} public pages; private SPA fallback is noindex.`);

const sitemap = INDEXABLE_PATHS.map(path => `  <url><loc>${escape(new URL(path, site).href)}</loc></url>`).join("\n");
await writeFile(new URL("sitemap.xml", dist), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap}\n</urlset>\n`);
await writeFile(new URL("robots.txt", dist), preview
  ? "User-agent: *\nDisallow: /\n"
  : `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${site}sitemap.xml\n`);

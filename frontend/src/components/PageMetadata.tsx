import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { trackPublicPage } from "@/lib/analytics";
import { metadataFor, structuredData } from "@/lib/public-metadata";
import { emailConfirmationRequest } from "@/lib/email-link";

export default function PageMetadata() {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  const confirmation = emailConfirmationRequest(location);
  useEffect(() => { trackPublicPage(); }, [location.key]);
  useEffect(() => {
    const metadata = metadataFor(pathname);
    document.title = metadata.title;
    const setMeta = (selector: string, value: string) => {
      const meta = document.querySelector<HTMLMetaElement>(selector);
      if (meta) meta.content = value;
    };
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'])
      setMeta(selector, metadata.description);
    for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]', 'meta[property="og:image:alt"]'])
      setMeta(selector, metadata.title);
    setMeta('meta[property="og:type"]', metadata.type);
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robots) robots.content = robots.dataset.deploymentPolicy === "preview" || !metadata.index || confirmation.code || confirmation.invalid
      ? "noindex, nofollow" : "index, follow";
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) return;
    canonical.href = new URL(pathname, canonical.href).href;
    setMeta('meta[property="og:url"]', canonical.href);
    const data = structuredData(pathname, new URL("/", canonical.href).href);
    let script = document.getElementById("public-structured-data");
    if (data && !confirmation.code && !confirmation.invalid) {
      if (!script) {
        script = document.createElement("script");
        script.id = "public-structured-data";
        script.setAttribute("type", "application/ld+json");
        document.head.append(script);
      }
      script.textContent = JSON.stringify(data);
    } else script?.remove();
  }, [pathname, confirmation.code, confirmation.invalid]);
  return null;
}

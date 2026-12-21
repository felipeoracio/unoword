import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App.tsx";
import { queryClient } from "./lib/queryClient";
import { emailConfirmationRequest } from "./lib/email-link";
import { initializeAnalytics } from "./lib/analytics";

initializeAnalytics();

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* Live editor updates must not defer a verified route departure indefinitely. */}
      <BrowserRouter useTransitions={false}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);

// Email confirmation has different content from the public prerendered home.
const confirmation = emailConfirmationRequest();
if (
  (window.location.pathname === "/" || window.location.pathname === "/blog" || window.location.pathname.startsWith("/blog/")) &&
  root.dataset.prerendered === "true" &&
  root.dataset.prerenderedPath === (window.location.pathname.replace(/\/+$/, "") || "/") &&
  !confirmation.code &&
  !confirmation.invalid
)
  hydrateRoot(root, app);
else createRoot(root).render(app);

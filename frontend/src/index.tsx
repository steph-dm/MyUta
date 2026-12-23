import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ApolloProvider } from "@apollo/client";
import { RouterProvider } from "react-router-dom";
// Sonner injects its CSS as a <style> tag, which our CSP blocks; load it as a stylesheet.
import "sonner/dist/styles.css";
import "./index.css";
import "./i18n";
import { AuthProvider } from "./contexts/AuthContext";
import { PlayerProvider } from "./contexts/PlayerContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ErrorBoundary } from "./components/shared/chrome";
import Toasts from "./components/shared/Toasts";
import { onLeavePage } from "./lib/accountPage";
import { createApolloClient } from "./lib/apollo";
import { initAnalytics } from "./lib/analytics";
import { router } from "./router";

const client = createApolloClient();
initAnalytics();

// After a deploy, old chunk names disappear: reload once to get the new ones.
window.addEventListener("vite:preloadError", (event) => {
  const key = "myuta-chunk-reload";
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "1");
  event.preventDefault();
  window.location.reload();
});
window.setTimeout(() => sessionStorage.removeItem("myuta-chunk-reload"), 10_000);

const root = createRoot(document.getElementById("root")!);
onLeavePage(() => root.unmount());
root.render(
  <StrictMode>
    <Suspense fallback={null}>
      <ErrorBoundary>
        <ApolloProvider client={client}>
          <ThemeProvider>
            <AuthProvider>
              <PlayerProvider>
                <RouterProvider router={router} />
                <Toasts />
              </PlayerProvider>
            </AuthProvider>
          </ThemeProvider>
        </ApolloProvider>
      </ErrorBoundary>
    </Suspense>
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

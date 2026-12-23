import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";

export default defineConfig({
  integrations: [
    preact({ compat: true }),
    {
      name: "wikisprint-routes",
      hooks: {
        "astro:server:setup": ({ server }) => {
          server.middlewares.use((request, _response, next) => {
            if (request.headers.accept?.includes("text/html") && request.url) {
              const url = new URL(request.url, "http://localhost");
              if (/^\/(account|profile|friends|notifications|player|settings|about|leaderboards?|pair|run|result|race)(\/|$)/.test(url.pathname)) {
                request.url = "/" + url.search;
              }
            }
            next();
          });
        },
      },
    },
  ],
  devToolbar: { enabled: false },
  vite: {
    resolve: { dedupe: ["preact"] },
    optimizeDeps: { include: ["@convex-dev/auth/react", "convex/react", "preact/hooks", "preact/compat"] },
  },
});

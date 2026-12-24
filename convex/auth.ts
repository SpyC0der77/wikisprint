import Google from "@auth/core/providers/google";
import { Anonymous } from "@convex-dev/auth/providers/Anonymous";
import { convexAuth } from "@convex-dev/auth/server";

const DEV_ORIGINS = ["http://localhost:4321"];

function siteUrl() {
  return (process.env.SITE_URL ?? "").replace(/\/$/, "");
}

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [Anonymous, Google],
  callbacks: {
    redirect: async ({ redirectTo }) => {
      const base = siteUrl();
      if (redirectTo.startsWith("/") || redirectTo.startsWith("?")) return `${base}${redirectTo}`;
      let url: URL;
      try {
        url = new URL(redirectTo);
      } catch {
        throw new Error(`Invalid redirectTo: ${redirectTo}`);
      }
      if (url.origin === base || DEV_ORIGINS.includes(url.origin)) return url.toString();
      throw new Error(`Invalid redirectTo ${redirectTo} for configured SITE_URL: ${base}`);
    },
  },
});

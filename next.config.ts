import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

// Optional analytics script origin (Umami) — allowed in the CSP only when
// configured at build time. Empty/unset → no third-party origins at all.
const umamiOrigin = (() => {
  try {
    const url = process.env.NEXT_PUBLIC_UMAMI_URL;
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
})();

// Umami Cloud (cloud.umami.is) serves its script from one origin but sends
// the actual tracking payload to a *different* one (gateway.umami.is) —
// confirmed via a live CSP violation in prod (2026-08-10): every beacon was
// silently dropped by the browser because connect-src only trusted the
// script's own origin. Self-hosted Umami serves both from the same origin,
// so this extra allowance is scoped to Umami Cloud specifically.
const umamiConnectExtra =
  umamiOrigin === "https://cloud.umami.is" ? " https://gateway.umami.is" : "";

// Optional Sentry ingest origin — the browser SDK sends events/traces via
// fetch to the DSN's host, which CSP's connect-src blocks by default. Derived
// from the same DSN the client init already reads, so no separate config.
const sentryOrigin = (() => {
  try {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    return dsn ? new URL(dsn).origin : "";
  } catch {
    return "";
  }
})();

// Baseline CSP: blocks external script injection, framing, plugin content,
// and form hijacking. `script-src` keeps 'unsafe-inline' because Next's
// bootstrap inline scripts require it without per-request nonces (which need
// dynamic rendering everywhere); external origins are still restricted.
// React needs eval() for dev-only debugging features; production never does.
const scriptEval =
  process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${scriptEval} ${umamiOrigin}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${umamiOrigin}${umamiConnectExtra} ${sentryOrigin}`.trim(),
  // Sentry's Session Replay integration compresses events in a blob: web
  // worker. No sentryOrigin (DSN unset) → 'self' only, unchanged from today.
  `worker-src 'self'${sentryOrigin ? " blob:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle (.next/standalone) for the Docker image.
  output: "standalone",

  // loadCedict accepts a caller-supplied path for tests, so the bundler cannot
  // infer its runtime file from the dynamic read. Include only the default
  // dictionary for the two API routes that call it via reading/deckAdd.ts.
  outputFileTracingIncludes: {
    "/api/reading/deck": ["./prisma/data/cedict/cedict.json.gz"],
    "/api/reading/deck/batch": ["./prisma/data/cedict/cedict.json.gz"],
  },

  // Video link: every HSK Nest video shows the same memorable
  // "hsknest.com/quiz" on screen, tagged as coming from YouTube. Description
  // links add ?v=<part> so a clicked link also says which video (typed visits
  // just count as YouTube). Everyone then gets the normal first-run flow.
  // Temporary (307) so a later landing change takes effect at once.
  async redirects() {
    return [
      {
        source: "/quiz",
        has: [{ type: "query", key: "v", value: "(?<v>\\d{1,3})" }],
        destination: "/?utm_source=youtube&utm_campaign=quiz:v",
        permanent: false,
      },
      {
        source: "/quiz",
        destination: "/?utm_source=youtube&utm_campaign=quiz",
        permanent: false,
      },
    ];
  },

  // Baseline security headers. HSTS is best set at the TLS-terminating
  // proxy (see docs/DEPLOYMENT.md); we also emit it here as defense in
  // depth so a misconfigured proxy never ships a plain-HTTP session.
  async headers() {
    return [
      {
        // Audio pack content is content-hashed (word/sentence clips) or
        // otherwise stable per-slug (story narration) — a filename never
        // changes meaning, only a version bump introduces a new one. ~143MB
        // of this was being re-served from the VPS on every session with no
        // client-side caching at all (see docs/AUDIO.md).
        source: "/audio/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

// Wrap with Sentry to enable source-map upload and error tracking.
// No-op when SENTRY_DSN is unset — self-hosters are unaffected.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true, // Suppress warnings if no auth token
});

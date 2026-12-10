import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  
  // Only enable in production
  enabled: process.env.NODE_ENV === "production",
  
  // Performance monitoring — sample 10% of transactions
  tracesSampleRate: 0.1,
  
  // No session replay: a recording of someone's screen is personal data sent abroad, and nobody consented to it.
  // Errors and timings only, without cookies, IP address or the signed-in person's details.
  sendDefaultPii: false,

  integrations: [
    Sentry.browserTracingIntegration(),
  ],

  // Filter out noisy errors
  ignoreErrors: [
    "ResizeObserver loop",
    "Network request failed",
    "Load failed",
    "ChunkLoadError",
  ],
});

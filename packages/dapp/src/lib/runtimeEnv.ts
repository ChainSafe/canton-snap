// SPDX-License-Identifier: Apache-2.0

// Deployment settings from window.__ENV__ (/env.js, written at container start),
// falling back to Vite's build-time env. Read at runtime because the minifier
// folds `import.meta.env.X === "true"` into a constant at build time.

export type RuntimeEnvKey =
  | "VITE_MIDDLEWARE_URL"
  | "VITE_NETWORK"
  | "VITE_ENABLE_NON_CUSTODIAL"
  | "VITE_OFFERS_SAMPLE";

export type RuntimeEnv = Partial<Record<RuntimeEnvKey, string>>;

declare global {
  interface Window {
    __ENV__?: RuntimeEnv;
  }
}

// Static references: Vite only replaces `import.meta.env.X` written out in full.
const BUILD_ENV: RuntimeEnv = {
  VITE_MIDDLEWARE_URL: import.meta.env.VITE_MIDDLEWARE_URL,
  VITE_NETWORK: import.meta.env.VITE_NETWORK,
  VITE_ENABLE_NON_CUSTODIAL: import.meta.env.VITE_ENABLE_NON_CUSTODIAL,
  VITE_OFFERS_SAMPLE: import.meta.env.VITE_OFFERS_SAMPLE,
};

function currentRuntimeEnv(): RuntimeEnv | undefined {
  return typeof window === "undefined" ? undefined : window.__ENV__;
}

/** A non-empty runtime value wins; otherwise the build-time value, if any. */
export function readEnv(
  key: RuntimeEnvKey,
  runtime: RuntimeEnv | undefined = currentRuntimeEnv(),
  build: RuntimeEnv = BUILD_ENV,
): string | undefined {
  const value = runtime?.[key];
  if (typeof value === "string" && value !== "") return value;
  return build[key];
}

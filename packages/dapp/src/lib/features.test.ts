// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

type Flag = "NON_CUSTODIAL_ENABLED" | "OFFERS_SAMPLE_ENABLED";

// features.ts reads the flags at import time, so each case re-imports it.
async function loadFlag(
  env?: Record<string, string>,
  flag: Flag = "NON_CUSTODIAL_ENABLED",
): Promise<boolean> {
  vi.resetModules();
  if (env) vi.stubGlobal("window", { __ENV__: env });
  return (await import("./features"))[flag];
}

describe("NON_CUSTODIAL_ENABLED", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is on when the runtime env says true", async () => {
    expect(await loadFlag({ VITE_ENABLE_NON_CUSTODIAL: "true" })).toBe(true);
  });

  it("is off for any other runtime value", async () => {
    expect(await loadFlag({ VITE_ENABLE_NON_CUSTODIAL: "false" })).toBe(false);
    expect(await loadFlag({ VITE_ENABLE_NON_CUSTODIAL: "TRUE" })).toBe(false);
  });

  it("is off with no runtime env and no build value", async () => {
    expect(await loadFlag()).toBe(false);
  });
});

describe("OFFERS_SAMPLE_ENABLED", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is on only when the runtime env says true", async () => {
    expect(await loadFlag({ VITE_OFFERS_SAMPLE: "true" }, "OFFERS_SAMPLE_ENABLED")).toBe(true);
    expect(await loadFlag({ VITE_OFFERS_SAMPLE: "false" }, "OFFERS_SAMPLE_ENABLED")).toBe(false);
    expect(await loadFlag(undefined, "OFFERS_SAMPLE_ENABLED")).toBe(false);
  });
});

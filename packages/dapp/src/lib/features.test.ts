// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

// features.ts reads the flag at import time, so each case re-imports it.
async function loadFlag(env?: Record<string, string>): Promise<boolean> {
  vi.resetModules();
  if (env) vi.stubGlobal("window", { __ENV__: env });
  return (await import("./features")).NON_CUSTODIAL_ENABLED;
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

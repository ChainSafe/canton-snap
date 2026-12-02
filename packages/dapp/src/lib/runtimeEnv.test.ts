// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { readEnv } from "./runtimeEnv";

describe("readEnv", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefers the runtime value over the build value", () => {
    expect(
      readEnv(
        "VITE_ENABLE_NON_CUSTODIAL",
        { VITE_ENABLE_NON_CUSTODIAL: "true" },
        { VITE_ENABLE_NON_CUSTODIAL: "false" },
      ),
    ).toBe("true");
  });

  it("falls back to the build value when the runtime value is empty or missing", () => {
    const build = { VITE_NETWORK: "devnet" };
    expect(readEnv("VITE_NETWORK", { VITE_NETWORK: "" }, build)).toBe("devnet");
    expect(readEnv("VITE_NETWORK", {}, build)).toBe("devnet");
    expect(readEnv("VITE_NETWORK", undefined, build)).toBe("devnet");
  });

  it("returns undefined when neither source sets the key", () => {
    expect(readEnv("VITE_MIDDLEWARE_URL", {}, {})).toBeUndefined();
  });

  it("reads window.__ENV__ by default", () => {
    vi.stubGlobal("window", { __ENV__: { VITE_MIDDLEWARE_URL: "https://mw.example" } });
    expect(readEnv("VITE_MIDDLEWARE_URL")).toBe("https://mw.example");
  });

  it("ignores non-string runtime values", () => {
    const runtime = { VITE_NETWORK: 1 } as unknown as Record<string, string>;
    expect(readEnv("VITE_NETWORK", runtime, { VITE_NETWORK: "local" })).toBe("local");
  });
});

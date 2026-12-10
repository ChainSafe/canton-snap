// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

// ethereum.ts reads VITE_SNAP_ID at import time, so each case re-imports it.
async function load(snapId: string) {
  vi.resetModules();
  vi.stubEnv("VITE_SNAP_ID", snapId);
  return import("./ethereum");
}

// Records every wallet request and answers it with `handle`.
function stubWallet(handle: (method: string) => unknown) {
  const calls: { method: string; params?: unknown }[] = [];
  const request = async (args: { method: string; params?: unknown }) => {
    calls.push(args);
    return handle(args.method);
  };
  vi.stubGlobal("window", { ethereum: { request } });
  return calls;
}

describe("invokeSnap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("requests the pinned version before it invokes the published Snap", async () => {
    const calls = stubWallet((method) => (method === "wallet_invokeSnap" ? { ok: true } : {}));
    const { invokeSnap } = await load("npm:@chainsafe/canton-snap");

    await expect(invokeSnap("canton_signHash", { hash: "0x00" })).resolves.toEqual({ ok: true });
    expect(calls.map((c) => c.method)).toEqual(["wallet_requestSnaps", "wallet_invokeSnap"]);
    expect(calls[0].params).toEqual({ "npm:@chainsafe/canton-snap": { version: "^1.0.1" } });
  });

  it("doesn't invoke the Snap when the user declines the update", async () => {
    const calls = stubWallet((method) => {
      if (method === "wallet_requestSnaps") throw new Error("User rejected the request.");
      return {};
    });
    const { invokeSnap } = await load("npm:@chainsafe/canton-snap");

    await expect(invokeSnap("canton_signHash", { hash: "0x00" })).rejects.toThrow("User rejected");
    expect(calls.map((c) => c.method)).toEqual(["wallet_requestSnaps"]);
  });

  it("invokes a local Snap directly", async () => {
    const calls = stubWallet(() => ({}));
    const { invokeSnap } = await load("local:http://localhost:4040");

    await invokeSnap("canton_getPublicKey", { keyIndex: 0 });
    expect(calls.map((c) => c.method)).toEqual(["wallet_invokeSnap"]);
  });
});

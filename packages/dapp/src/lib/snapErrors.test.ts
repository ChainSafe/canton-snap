// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { NOT_ALLOWLISTED_MESSAGE, describeSnapInstallError } from "./snapErrors";

describe("describeSnapInstallError", () => {
  it("explains the allowlist refusal from standard MetaMask", () => {
    // Message shape from @metamask/snaps-controllers SnapController#assertIsInstallAllowed.
    const err = new Error(
      'Cannot install version "1.0.1" of snap "npm:@chainsafe/canton-snap": The snap is not on the allowlist.',
    );
    expect(describeSnapInstallError(err)).toBe(NOT_ALLOWLISTED_MESSAGE);
  });

  it("handles plain provider error objects", () => {
    const err = { code: -32603, message: "...: The snap is not on the allowlist." };
    expect(describeSnapInstallError(err)).toBe(NOT_ALLOWLISTED_MESSAGE);
    expect(describeSnapInstallError({ code: 4001, message: "User rejected" })).toBe(
      "User rejected",
    );
  });

  it("passes other errors through unchanged", () => {
    expect(describeSnapInstallError(new Error("User rejected the request."))).toBe(
      "User rejected the request.",
    );
    expect(describeSnapInstallError("boom")).toBe("boom");
  });
});

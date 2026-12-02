// SPDX-License-Identifier: Apache-2.0

// Standard MetaMask refuses unlisted Snaps that request protected permissions
// (ours uses snap_getEntropy) with "The snap is not on the allowlist."
// Until the Snap is listed, tell the user to use Flask instead.
export const NOT_ALLOWLISTED_MESSAGE =
  "Standard MetaMask can't install the Canton Snap yet because it isn't listed in MetaMask's " +
  "Snaps registry. Use MetaMask Flask (metamask.io/flask) in a separate browser profile.";

// Provider errors can arrive as plain `{ code, message }` objects, not Errors.
function errorMessage(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

export function describeSnapInstallError(err: unknown): string {
  const message = errorMessage(err);
  if (/not on the allowlist/i.test(message)) return NOT_ALLOWLISTED_MESSAGE;
  return message;
}

// SPDX-License-Identifier: Apache-2.0

/**
 * Prepares canton-middleware's local Docker stack for recipe A.
 *
 * A fresh stack has no allowlisted sender and no registered user to send to.
 * This makes two throwaway EVM keys, allowlists both through the local admin
 * API, and registers the second as a custodial user to receive the transfer.
 * It prints shell exports for the test:
 *
 *   eval "$(node test/e2e/local-setup.mjs)"
 *
 * The keys only ever exist on the local stack. Run it again before each test
 * run: an address registers only once.
 */

import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";

const API = process.env.MIDDLEWARE_URL ?? "http://localhost:8081";
// The local stack's default ADMIN_API_KEY.
const ADMIN_KEY = process.env.ADMIN_API_KEY ?? "local-admin-key";

const hex = (bytes) => Buffer.from(bytes).toString("hex");

function newKey() {
  const priv = secp256k1.utils.randomPrivateKey();
  const pub = secp256k1.getPublicKey(priv, false).slice(1);
  return { privKey: `0x${hex(priv)}`, address: `0x${hex(keccak_256(pub).slice(-20))}` };
}

// EIP-191 personal_sign, as in register.js.
function eip191Sign(privKey, message) {
  const prefixed = Buffer.concat([
    Buffer.from(`\x19Ethereum Signed Message:\n${Buffer.byteLength(message, "utf8")}`, "utf8"),
    Buffer.from(message, "utf8"),
  ]);
  const sig = secp256k1.sign(keccak_256(prefixed), privKey.slice(2));
  return `0x${sig.toCompactHex()}${(sig.recovery + 27).toString(16).padStart(2, "0")}`;
}

async function post(path, body, headers = {}) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`POST ${path} returned ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : {};
}

const allowlist = (address) =>
  post("/admin/whitelist", { evm_address: address }, { Authorization: `Bearer ${ADMIN_KEY}` });

try {
  const sender = newKey();
  const recipient = newKey();
  await allowlist(sender.address);
  await allowlist(recipient.address);

  const message = `register:${Math.floor(Date.now() / 1000)}`;
  const registered = await post("/register", {
    signature: eip191Sign(recipient.privKey, message),
    message,
  });
  // The transfer API matches a recipient address exactly, so pass it on in the
  // checksummed form the stack stored and returned.
  const recipientAddress = registered.evm_address;
  if (recipientAddress?.toLowerCase() !== recipient.address) {
    throw new Error(`registered ${recipientAddress}, expected ${recipient.address}`);
  }

  console.error(`Allowlisted sender ${sender.address}; registered recipient ${recipientAddress}`);
  console.log(`export SNAP_E2E_EVM_PRIVKEY=${sender.privKey}`);
  console.log(`export SNAP_E2E_RECIPIENT_EVM=${recipientAddress}`);
} catch (err) {
  console.error(`local-setup against ${API} failed: ${err.message}`);
  process.exit(1);
}

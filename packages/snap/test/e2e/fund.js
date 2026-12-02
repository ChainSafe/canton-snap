// SPDX-License-Identifier: Apache-2.0

/**
 * Funding a Snap-derived party.
 *
 * The Snap derives a party that has never existed before, so it has no balance,
 * and minting is an operator action. Both ways use scripts tracked in
 * canton-middleware (set MIDDLEWARE_REPO to that checkout):
 *
 * - Local Docker stack (SNAP_E2E_FUND=docker): scripts/utils/fund-wallet.go reads
 *   the running stack's own config, so no config file is needed. It mints DEMO
 *   and PROMPT to a registered EVM address.
 * - Any other deployment: scripts/remote/mint-to-party.go with MINT_CONFIG, an
 *   api-server config holding operator credentials for that network.
 *
 * Without either, the test prints the command and fails, rather than timing out
 * on an empty balance and leaving someone to guess why.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const REPO = process.env.MIDDLEWARE_REPO;
const MODE = process.env.SNAP_E2E_FUND; // "docker" for the local stack
const CONFIG = process.env.MINT_CONFIG; // operator config for mint-to-party.go

const DOCKER_SCRIPT = "scripts/utils/fund-wallet.go";
const MINT_SCRIPT = "scripts/remote/mint-to-party.go";

export function fundingCommand({ party, evmAddress }, amount) {
  if (MODE === "docker") {
    return `printf '%s\\n%s\\n' ${evmAddress} ${amount} | go run ${DOCKER_SCRIPT}`;
  }
  return `go run ${MINT_SCRIPT} -config ${CONFIG ?? "<operator config>"} -party "${party}" -amount ${amount}`;
}

function runGo(args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "go",
      ["run", ...args],
      { cwd: REPO, timeout: 180000 },
      (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(stdout)),
    );
    if (input !== undefined) child.stdin.end(input);
  });
}

/**
 * Mint to a party. Returns the script's output, or throws with the command to
 * run if it could not.
 *
 * @param {{party: string, evmAddress: string}} who the registered party and its EVM address
 * @param {string} amount decimal string
 */
export async function fundParty(who, amount = "100") {
  const command = fundingCommand(who, amount);
  if (!REPO) {
    throw new Error(
      `Cannot fund ${who.party}: set MIDDLEWARE_REPO to the canton-middleware checkout, ` +
        `or fund it yourself first from that checkout with:\n    ${command}`,
    );
  }

  let args;
  let input;
  if (MODE === "docker") {
    args = [DOCKER_SCRIPT];
    input = `${who.evmAddress}\n${amount}\n`;
  } else {
    if (!CONFIG) {
      throw new Error(
        `Cannot fund ${who.party}: set SNAP_E2E_FUND=docker for the local Docker stack, ` +
          `or MINT_CONFIG to an operator api-server config for this network.`,
      );
    }
    args = [MINT_SCRIPT, "-config", CONFIG, "-party", who.party, "-amount", String(amount)];
  }
  if (!existsSync(join(REPO, args[0]))) {
    throw new Error(`${args[0]} not found under MIDDLEWARE_REPO=${REPO}`);
  }

  try {
    return await runGo(args, input);
  } catch (err) {
    // The script's own stderr is far more useful than the exit code.
    throw new Error(
      `Minting to ${who.party} failed.\n  command: ${command}\n` +
        `  stderr: ${(err.stderr || err.message || "").slice(0, 500)}`,
    );
  }
}

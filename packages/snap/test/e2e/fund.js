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

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const REPO = process.env.MIDDLEWARE_REPO;
const MODE = process.env.SNAP_E2E_FUND; // "docker" for the local stack
const CONFIG = process.env.MINT_CONFIG; // operator config for mint-to-party.go

const DOCKER_SCRIPT = "scripts/utils/fund-wallet.go";
const MINT_SCRIPT = "scripts/remote/mint-to-party.go";

// `go run` compiles first, which is slow on a cold build cache. The test that
// funds sets its own timeout above this one, so this error is the one you see.
export const FUND_TIMEOUT_MS = 180000;

const ERROR_LINE = /^\s*ERROR:/;

export function fundingCommand({ party, evmAddress }, amount) {
  if (MODE === "docker") {
    return `printf '%s\\n%s\\n' ${evmAddress} ${amount} | go run ${DOCKER_SCRIPT}`;
  }
  return `go run ${MINT_SCRIPT} -config ${CONFIG ?? "<operator config>"} -party "${party}" -amount ${amount}`;
}

function runGo(args, input) {
  return new Promise((resolve, reject) => {
    // `go run` starts the compiled script as its own child, so the timeout kills
    // the whole process group. Only spawn honours `detached`; execFile drops it.
    const child = spawn("go", ["run", ...args], { cwd: REPO, detached: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    child.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, FUND_TIMEOUT_MS);

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(Object.assign(err, { stdout, stderr }));
    });
    // "close" waits for the pipes; on a timeout the group kill closes them.
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (timedOut) reject({ timedOut, stdout, stderr });
      else if (code !== 0) {
        reject(
          Object.assign(new Error(`go run exited with ${signal ?? code}`), { stdout, stderr }),
        );
      } else resolve({ stdout, stderr });
    });

    // The script may exit before reading its input; that's not an error here.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

/**
 * The script's ERROR lines, from either stream. Without any, the end of
 * stderr: its start is connection logging, which would hide the reason.
 */
function failureDetail({ stdout = "", stderr = "", message = "" }) {
  const errors = `${stdout}\n${stderr}`
    .split("\n")
    .filter((line) => ERROR_LINE.test(line))
    .map((line) => line.trim());
  return errors.length > 0 ? errors.join("\n    ") : (stderr || message).trim().slice(-800);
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

  const failed = (detail) =>
    new Error(`Minting to ${who.party} failed.\n  command: ${command}\n  output:\n    ${detail}`);

  let out;
  try {
    out = await runGo(args, input);
  } catch (err) {
    if (err.timedOut) {
      const tail = failureDetail(err);
      throw failed(
        `timed out after ${FUND_TIMEOUT_MS / 1000} s, and was killed${tail ? `. Last output:\n    ${tail}` : ""}`,
      );
    }
    throw failed(failureDetail(err));
  }
  // fund-wallet.go before canton-middleware#443 printed a failed mint and
  // still exited 0, so the exit code alone isn't enough.
  if (`${out.stdout}\n${out.stderr}`.split("\n").some((line) => ERROR_LINE.test(line))) {
    throw failed(failureDetail(out));
  }
  return out.stdout;
}

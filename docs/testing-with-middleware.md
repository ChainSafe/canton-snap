# Testing the Canton Snap with Middleware (Local Development)

---

## Prerequisites

### 1. MetaMask Flask

**MetaMask Flask is required.** Local snaps are a developer feature rejected by the standard MetaMask extension. The published npm Snap also needs Flask until it is listed in MetaMask's Snaps registry, because its `snap_getEntropy` and `endowment:rpc` permissions need MetaMask's allowlist.

> **Browser profile:** Run MetaMask Flask in a **dedicated browser profile** that does not have the standard MetaMask extension installed. Both extensions inject `window.ethereum` and conflict with each other — the dApp will behave unpredictably if both are active in the same profile.

### 2. Node.js

```bash
node --version   # v18 or higher
```

### 3. Middleware

Clone the [canton-middleware](https://github.com/ChainSafe/canton-middleware) repo and start the local stack:

```bash
make docker-up     # start Canton ledger + PostgreSQL + middleware API
make docker-down   # stop and remove containers
```

Verify the API is up:

```bash
curl http://localhost:8081/health
# Expected: OK
```

---

## Setup

```bash
npm install

cp packages/snap/.env.example packages/snap/.env
cp packages/dapp/.env.example packages/dapp/.env
```

Edit each `.env` as needed. For local snap dev set `VITE_SNAP_ID=local:http://localhost:4040` in `packages/dapp/.env`; the port must match `VITE_SNAP_PORT` in `packages/snap/.env` (default: `4040`).

If the middleware stack has read-endpoint auth enabled (an `auth` block in its api-server config), the SIWE sign-in message must match that config's `domain`/`uri`. The local docker stack expects `localhost` / `http://localhost`, while the dev server runs on port 3000, so also set in `packages/dapp/.env`:

```bash
VITE_SIWE_DOMAIN=localhost
VITE_SIWE_URI=http://localhost
```

The non-custodial (Snap) registration is off unless `packages/dapp/.env` sets:

```bash
VITE_ENABLE_NON_CUSTODIAL=true
```

Without it, registration goes straight to the custodial flow and the Snap is never installed.

---

## Starting the Dev Servers

```bash
npm run build          # build snap + dApp
npm run serve          # start snap (4040) + dApp (3000) together

# Or individually:
npm run serve:snap     # http://localhost:4040
npm run dev:dapp       # http://localhost:3000
```

Open the dApp at **http://localhost:3000** — in the browser profile where MetaMask Flask is installed.

---

## Architecture

The snap signs the 32-byte transaction hash returned by the middleware — it never contacts the middleware directly.

```
Canton dApp (browser)
    │
    ├── wallet_invokeSnap ──────────────────► MetaMask Flask
    │                                              │
    │                                         Canton Snap
    │                                         (key derivation + signing)
    │
    └── fetch(http://localhost:8081/...) ────► Middleware API
                                                   │
                                              Canton Ledger (gRPC)
```

---

## dApp Pages

The UI guides users through the flow. Pages in order:

| Page | Description |
|---|---|
| **Landing** | Connect MetaMask wallet |
| **Registration Choice** | Choose Custodial or Non-Custodial mode |
| **Custodial Registration** | One-click: middleware holds your Canton key |
| **Non-Custodial Registration** | Install snap → sign registration → submit |
| **Registration Done** | Party ID and fingerprint confirmed |
| **Dashboard: Profile** | Party details, key mode, snap version and install status |
| **Dashboard: Balances** | ERC-20 token balances for the registered Canton party |
| **Dashboard: Transfer** | Send tokens to another Canton party via the snap |
| **Dashboard: Activity** | ERC-20 transfer history (requires relayer — see Limitations) |

---

## Registration: Whitelist Requirement

Before an address can register, it must be whitelisted on the middleware. From the `canton-middleware` repo:

```bash
go run ./scripts/utils/whitelist.go --address <evm-address>
```

Or through the admin API, which the local stack enables with the key `local-admin-key`:

```bash
curl -X POST http://localhost:8081/admin/whitelist \
  -H "Authorization: Bearer local-admin-key" -H "Content-Type: application/json" \
  -d '{"evm_address":"<evm-address>"}'
```

Registration will return an error until the address is whitelisted.

---

## Transfer Testing: Fund the Wallet

To test transfers, the Canton party must hold tokens. From the `canton-middleware` repo, run the funding script, which reads the running Docker stack's config and prompts for the registered EVM address and an amount. It mints that amount of both DEMO and PROMPT:

```bash
go run ./scripts/utils/fund-wallet.go
```

---

## New Device Recovery

The Snap stores no key. It re-derives the Canton key from MetaMask's secret recovery phrase on every call, so restoring the phrase restores the party:

1. In a fresh browser profile, install MetaMask Flask and choose **Import an existing wallet** with the same secret recovery phrase.
2. Open the dApp and connect the same EVM account. It's already registered, so the dApp goes straight to the dashboard. Install the Snap from the **Profile** tab, using the same Snap ID as before (`npm:@chainsafe/canton-snap`, or the same `local:` URL).
3. The Snap reports the same Canton fingerprint, so the dashboard shows the same party and balances, and transfers sign as before.

The key comes from `snap_getEntropy`, which derives from the wallet's primary secret recovery phrase. An account imported by private key, or a second phrase added later, doesn't change it. A different Snap ID, such as a `local:` install instead of the npm one, derives a different party.

---

## Tests

```bash
npm test              # crypto unit tests + snap integration tests
npm run test:snap     # snap integration tests only (jest + @metamask/snaps-jest)
npm run test:e2e      # Snap-signed transfer against a live middleware (see packages/snap/test/e2e/README.md)
```

---

## Current Limitations

**MetaMask Flask required** — The Snap is published to npm but not yet listed in MetaMask's Snaps registry, so only MetaMask Flask users can install it.

**Local snap mode** — Local development uses `local:http://localhost:4040` and requires MetaMask Flask. Published snap mode uses `npm:@chainsafe/canton-snap` and also requires Flask until the Snap is listed.

**Each developer runs their own snap server** — The `local:` snap ID is bound to localhost; teammates cannot share one instance.

**Activity tab requires relayer/bridge** — The Activity UI is built and reads ERC-20 transfer logs from the Canton EVM RPC. Populating real transaction history depends on the relayer or bridge being deployed and indexing events. This is the primary remaining integration work.

---

## TODO

- **Relayer / bridge integration** — Deploy and connect the relayer or bridge so the Activity tab has real transaction history to display. The UI and log-fetching logic are complete on the dApp side.

---

## Quick Reference

| | |
|---|---|
| Canton dApp | http://localhost:3000 |
| Snap server | http://localhost:4040 (set via `VITE_SNAP_PORT` in `packages/snap/.env`) |
| Snap ID | `local:http://localhost:4040` |
| Middleware API | http://localhost:8081 |

| Command | Purpose |
|---|---|
| `make docker-up` | Start middleware stack (Canton + DB + API) |
| `make docker-down` | Stop middleware stack |
| `npm run serve` | Start snap + dApp together |
| `npm run serve:snap` | Snap server only |
| `npm run dev:dapp` | dApp dev server only |
| `npm run build` | Build snap + dApp |
| `npm run watch:snap` | Snap hot-reload |
| `npm test` | All tests |
| `npm run lint` | Lint all packages |
| `npm run format` | Format all packages |

| Middleware script | Purpose |
|---|---|
| `go run ./scripts/utils/whitelist.go --address <addr>` | Whitelist an EVM address for registration |
| `go run ./scripts/utils/fund-wallet.go` | Fund a registered address with DEMO and PROMPT for transfer testing (prompts for the address and amount) |

| Middleware endpoint | Purpose |
|---|---|
| `POST /register` | Custodial or non-custodial registration |
| `POST /register/prepare-topology` | Step 1 of non-custodial registration |

| Snap method | Dialog | Purpose |
|---|---|---|
| `canton_getPublicKey` | Yes | Key derivation + SPKI + fingerprint |
| `canton_signTopology` | Yes | Sign Canton topology multihash |
| `canton_signHash` | Yes | Sign a 32-byte Canton transaction hash with optional metadata |
| `canton_getFingerprint` | First use per origin + key index | Fingerprint lookup only |

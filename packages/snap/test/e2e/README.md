# Snap end-to-end test

Milestone 5 asks for an end-to-end test of the MetaMask Snap. Everything else in
these repositories proves one leg of it: the Snap unit tests drive signing but
submit nothing, and the middleware integration tests complete real transfers but
sign them with a Go keypair. The argument that the Snap can move a CIP-56 token
is, across those two suites, transitive. This test closes it.

`transfer.e2e.test.js` runs one transfer where the only Canton signature comes
from inside the Snap:

1. Derive the Canton key and read back the fingerprint. Only public material is
   returned, and the test asserts the response carries exactly three fields.
2. Register the derived key as an external party, so the party id carries the
   Snap's fingerprint.
3. Ask the middleware to prepare a transfer, and check the prepared transaction
   is sending from that party.
4. Sign the prepared hash in the Snap, through the approval dialog.
5. Execute, then read the recipient's balance back off the ledger.
6. Decline a signature and assert the Snap returns an error rather than a
   signature.

The Snap's private key is derived from `snap_getEntropy` on each call and is
never returned, so no key material is held anywhere else in this flow.

## Requirements

- Node 20 or later. Verified on 22.20.0. Node 18 cannot run the build toolchain.
- A canton-middleware deployment: the local Docker stack (recipe A) or a network
  where you have an allowlisted sender (recipes B and C).
- Go 1.24 or later, for the funding scripts in a canton-middleware checkout
  (recipes A and C).

`npm run test:e2e` builds the Snap first. That matters: the Snap under test is
the bundle in `dist/`, so a stale bundle would silently test the previous build.
The test isn't part of `npm test`; CI runs it on demand (see the end of this page).

## Recipe A, on the local Docker stack

No credentials needed.

1. Start canton-middleware's local stack. Set up a checkout as in its README's
   [end-to-end suite](https://github.com/ChainSafe/canton-middleware#end-to-end-suite)
   section: Go 1.24+, Docker with Compose v2 and at least 8 GB of memory, the
   Daml SDK 3.4.8, a clone with submodules over HTTPS, and `make build-dars`.
   Then run `make devstack-up` there, which starts the stack without running
   the middleware's own suites. The stack serves its API on 8081, so the Snap
   simulator moves to 8091 below.
2. Run `npm ci` once at the root of this repository, then:

```bash
cd packages/snap
export MIDDLEWARE_URL=http://localhost:8081
# allowlists a throwaway sender and registers a throwaway recipient
eval "$(node test/e2e/local-setup.mjs)"

export SNAP_E2E_SNAP_PORT=8091
export SNAP_E2E_TOKEN_ADDRESS=0xDE30000000000000000000000000000000000001   # DEMO
export SNAP_E2E_SELF_PROVISION=1
export SNAP_E2E_FUND=docker
export MIDDLEWARE_REPO=/path/to/canton-middleware   # the checkout from step 1
npm run test:e2e
```

`local-setup.mjs` uses the stack's default admin key, `local-admin-key` (set
`ADMIN_API_KEY` to override it), and exports `SNAP_E2E_EVM_PRIVKEY` and
`SNAP_E2E_RECIPIENT_EVM`. The run then registers the Snap's key as a new
external party with that sender, mints DEMO and PROMPT to it with
`scripts/utils/fund-wallet.go` (which reads the running stack's config),
transfers to the recipient, and checks settlement. An address registers only
once, so run `local-setup.mjs` again before every run. Without that, the
register test fails with `user already registered` and the transfer tests fail
after it.

## Recipe B, against a party you already have

Use this when the Snap's party is already registered and funded on the target
network, for example DevNet with the default port.

```bash
export MIDDLEWARE_URL=https://middleware-api-dev1.01.chainsafe.dev
export SNAP_E2E_EVM_PRIVKEY=0x...        # allowlisted sender
export SNAP_E2E_RECIPIENT_PARTY='bob::1220...'
npm run test:e2e
```

## Recipe C, provisioning a party on another network

The test registers the Snap's derived key and mints to it with
`scripts/remote/mint-to-party.go`, which needs an api-server config holding
operator credentials for that network.

```bash
export MIDDLEWARE_URL=https://middleware-api-dev1.01.chainsafe.dev
export SNAP_E2E_EVM_PRIVKEY=0x...        # allowlisted sender
export SNAP_E2E_RECIPIENT_PARTY='bob::1220...'
export SNAP_E2E_SELF_PROVISION=1
export MIDDLEWARE_REPO=~/Dev/canton-middleware
export MINT_CONFIG=/path/to/operator-api-server-config.yaml
npm run test:e2e
```

Without `SNAP_E2E_SELF_PROVISION=1` the registration and funding test is
skipped, so the run reports a skip rather than passing silently.

## Environment

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MIDDLEWARE_URL` | yes | | API server base URL. The local Docker stack serves it on 8081 |
| `SNAP_E2E_EVM_PRIVKEY` | yes | | Sender's EVM key. Signs the auth headers and the registration. Must be allowlisted |
| `SNAP_E2E_RECIPIENT_PARTY` | one of | | Recipient Canton party id |
| `SNAP_E2E_RECIPIENT_EVM` | one of | | Recipient EVM address, resolved by the middleware. Use the checksummed (EIP-55) form: the lookup is exact |
| `SNAP_E2E_TOKEN` | no | `DEMO` | Token symbol |
| `SNAP_E2E_AMOUNT` | no | `1` | Amount to transfer |
| `SNAP_E2E_TOKEN_ADDRESS` | no | | ERC-20 facade address. Without it the settlement check is skipped |
| `SNAP_E2E_BALANCE_CHECK_EVM` | no | recipient EVM | Address whose balance proves settlement. Set it when routing by party |
| `SNAP_E2E_SNAP_PORT` | no | `8081` | Port of the simulated Snap server. Part of the Snap ID, so it selects the derived party |
| `SNAP_E2E_SELF_PROVISION` | no | off | `1` enables the register-and-fund test |
| `SNAP_E2E_FUND_AMOUNT` | no | `100` | Amount minted during self-provisioning |
| `SNAP_E2E_FUND` | recipe A | | `docker` mints with `scripts/utils/fund-wallet.go` against the local stack |
| `MIDDLEWARE_REPO` | recipes A, C | | canton-middleware checkout holding the funding scripts |
| `MINT_CONFIG` | recipe C | | Operator api-server config passed to `scripts/remote/mint-to-party.go` |

Set exactly one of `SNAP_E2E_RECIPIENT_PARTY` and `SNAP_E2E_RECIPIENT_EVM`. The
middleware rejects a request carrying both or neither, and the test fails early
rather than letting the backend reject it halfway through.

Routing by party and checking a balance are separate concerns. The balance read
goes through the ERC-20 facade and so needs an EVM address, which is why
`SNAP_E2E_BALANCE_CHECK_EVM` exists: it lets you route to a party and still
prove settlement. Leave both it and `SNAP_E2E_TOKEN_ADDRESS` unset and the run
proves submission but not settlement, which it warns about.

## Notes on the identity

The Snap's signing key is derived from the Snap ID, which in simulation is
`local:http://localhost:<port>`. snaps-jest picks a random port unless told
otherwise, so `jest.e2e.config.cjs` pins it to `SNAP_E2E_SNAP_PORT`, 8081 by
default. Changing the port changes the derived party, and a party registered and
funded under the old port is orphaned on that network. The published Snap,
`npm:@chainsafe/canton-snap`, is a different Snap ID again, so a party created
here is not the one a user gets in MetaMask.

## CI

The `Snap e2e` workflow runs recipe B against DevNet on demand (Actions → Snap
e2e → Run workflow). It needs these repository secrets: `SNAP_E2E_MIDDLEWARE_URL`,
`SNAP_E2E_EVM_PRIVKEY` and `SNAP_E2E_RECIPIENT_PARTY`, and the Snap's party at
port 8081 must already be registered and funded there.

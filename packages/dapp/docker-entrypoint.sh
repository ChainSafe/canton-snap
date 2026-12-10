#!/bin/sh
set -eu

# Writes the deployment settings to /env.js, which index.html loads before the
# app bundle (src/lib/runtimeEnv.ts). Values are validated, not escaped: none
# may contain a quote, backslash, whitespace or control character.

ENV_JS=/usr/share/nginx/html/env.js

fail() {
  echo "ERROR: $1" >&2
  exit 1
}

check_safe() {
  case "$2" in
    *[\"\\]* | *[[:space:]]* | *[[:cntrl:]]*)
      fail "$1 must not contain quotes, backslashes, whitespace or control characters"
      ;;
  esac
}

MIDDLEWARE_URL="${VITE_MIDDLEWARE_URL:-}"
NETWORK="${VITE_NETWORK:-}"
NON_CUSTODIAL="${VITE_ENABLE_NON_CUSTODIAL:-}"
OFFERS_SAMPLE="${VITE_OFFERS_SAMPLE:-}"

[ -n "$MIDDLEWARE_URL" ] || fail "VITE_MIDDLEWARE_URL is not set"
[ -n "$NETWORK" ] || fail "VITE_NETWORK is not set"

check_safe VITE_MIDDLEWARE_URL "$MIDDLEWARE_URL"
case "$MIDDLEWARE_URL" in
  http://* | https://*) ;;
  *) fail "VITE_MIDDLEWARE_URL must start with http:// or https://" ;;
esac

check_safe VITE_NETWORK "$NETWORK"

# Only "true" enables a flag; reject anything else so a typo isn't silently off.
check_flag() {
  case "$2" in
    "" | true | false) ;;
    *) fail "$1 must be true, false or unset (got '$2')" ;;
  esac
}

check_flag VITE_ENABLE_NON_CUSTODIAL "$NON_CUSTODIAL"
check_flag VITE_OFFERS_SAMPLE "$OFFERS_SAMPLE"

cat > "$ENV_JS" <<EOF
window.__ENV__ = {
  "VITE_MIDDLEWARE_URL": "$MIDDLEWARE_URL",
  "VITE_NETWORK": "$NETWORK",
  "VITE_ENABLE_NON_CUSTODIAL": "$NON_CUSTODIAL",
  "VITE_OFFERS_SAMPLE": "$OFFERS_SAMPLE"
};
EOF

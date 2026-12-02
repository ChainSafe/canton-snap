// SPDX-License-Identifier: Apache-2.0

import { readEnv } from "./runtimeEnv";

// Gates the registration choice and the Snap registration flow; off unless
// VITE_ENABLE_NON_CUSTODIAL=true. Dashboard and transfer UI branch on
// profile.keyMode instead, so they're unaffected.
export const NON_CUSTODIAL_ENABLED = readEnv("VITE_ENABLE_NON_CUSTODIAL") === "true";

/**
 * OFFERS_SAMPLE_ENABLED — when set, the Offers tab seeds illustrative sample
 * offers if the middleware returns none (or its outgoing endpoint isn't
 * deployed yet). A design/preview aid for the outgoing-offers flow; defaults
 * off so production never shows fixtures. Enable with VITE_OFFERS_SAMPLE=true.
 */
export const OFFERS_SAMPLE_ENABLED = import.meta.env.VITE_OFFERS_SAMPLE === "true";

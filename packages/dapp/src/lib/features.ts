// SPDX-License-Identifier: Apache-2.0

import { readEnv } from "./runtimeEnv";

// Gates the registration choice and the Snap registration flow; off unless
// VITE_ENABLE_NON_CUSTODIAL=true. Dashboard and transfer UI branch on
// profile.keyMode instead, so they're unaffected.
export const NON_CUSTODIAL_ENABLED = readEnv("VITE_ENABLE_NON_CUSTODIAL") === "true";

// Seeds the Offers tab with sample offers when the middleware returns none; a
// preview aid, off unless VITE_OFFERS_SAMPLE=true.
export const OFFERS_SAMPLE_ENABLED = readEnv("VITE_OFFERS_SAMPLE") === "true";

/**
 * GA4 commerce events — Founder Lifetime funnel.
 *
 * Standard GA4 e-commerce events so the $49 Founder Lifetime funnel shows up
 * in GA4 (property shadowtalk-ai-7a513) and can be toggled as Key Events:
 *
 *   begin_checkout — fired when a user clicks a Founder Lifetime CTA that
 *                    opens the offer/checkout surface (/pricing). `source`
 *                    records which CTA (enum, never a URL with content).
 *   purchase       — fired on CONFIRMED payment completion. NOTE: the app
 *                    currently has NO payment callback / success route
 *                    (Stripe config in src/lib/stripe.ts is dormant), so
 *                    nothing calls this yet — it ships ready-to-wire: call
 *                    trackFounderPurchase(transactionId) from the payment
 *                    success handler once a processor is attached.
 *
 * Payload contract (user-approved): currency USD, value 49, items
 * [{ item_name: "Founder Lifetime", price: 49 }]. transaction_id on purchase
 * only. No email, no uid, no user identity — enforced again centrally by
 * src/lib/ga4Privacy.ts sanitizeGa4Params().
 */

import { trackEvent } from "@/lib/ga4";
import type { Ga4Item } from "@/lib/ga4";

export const FOUNDER_LIFETIME_PRICE_USD = 49;

const FOUNDER_ITEMS: Ga4Item[] = [
  {
    item_id: "founder_lifetime",
    item_name: "Founder Lifetime",
    price: FOUNDER_LIFETIME_PRICE_USD,
    quantity: 1,
  },
];

/** Which Founder Lifetime CTA was clicked (stable enum, GA4-safe). */
export type FounderCheckoutSource =
  | "free_tier_strip"      // "Compare Free & Founder Lifetime →" strip (hero etc.)
  | "analytics_upgrade"    // "Upgrade for unlimited usage" on /analytics
  | "landing_hub_founder"  // "See Founder Lifetime" card on the landing hub
  | "landing_nav_pricing"; // "Free Access & Pricing" nav item on the landing page

export function trackFounderBeginCheckout(source: FounderCheckoutSource): void {
  try {
    trackEvent("begin_checkout", {
      currency: "USD",
      value: FOUNDER_LIFETIME_PRICE_USD,
      source,
      items: FOUNDER_ITEMS,
    });
  } catch {
    /* analytics must never break UX */
  }
}

/**
 * Fire ONLY on confirmed payment completion (payment success callback /
 * redirect handler). transaction_id must come from the payment processor —
 * never synthesized from user data.
 */
export function trackFounderPurchase(transactionId: string): void {
  try {
    if (!transactionId) return;
    trackEvent("purchase", {
      transaction_id: transactionId,
      currency: "USD",
      value: FOUNDER_LIFETIME_PRICE_USD,
      items: FOUNDER_ITEMS,
    });
  } catch {
    /* analytics must never break UX */
  }
}

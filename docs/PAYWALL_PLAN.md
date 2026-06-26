# Paywall plan (currently OFF for development)

Everything is **free and unlocked** right now. This is controlled by a single
switch so the paywall can come back later without re-architecting anything.

## The switch
[`src/config/features.ts`](../src/config/features.ts) → `UNLOCK_ALL = true`.

- `entitled(isSubscribed, feature)` returns `UNLOCK_ALL || isSubscribed`.
- While `UNLOCK_ALL` is `true`, every gate is open and the Paywall screen is
  effectively unreachable.
- To bring the paywall back: set `UNLOCK_ALL = false`. The gates below light up
  again immediately. (Later, replace the boolean with a real entitlement check —
  e.g. a Lemon Squeezy / store subscription synced into `isSubscribed`.)

## What is gated (when the paywall is ON)
These already route through `entitled(...)`, so flipping the switch is all it takes:

| Feature | Where | Free behavior when gated |
|---|---|---|
| **Unlimited reps** | server-side cap in the analyze-rep function; client sends `subscribed: entitled(...)` | capped at `FREE_REPS_PER_DAY` → `rep_limit` → Paywall |
| **Before/after voice comparison** | Progress → "Hear your progress" | shows "🔒 (Pro)", routes to Paywall |
| **Deep coaching insights** | Progress → COACHING list | free shows the single most recent pattern + "Unlock all" |

## What is FREE on purpose (do not gate)
- The **naturalness feedback + rephrasing** ("a more natural way to say it") — this
  is the core value; keep it free.
- All of Phase 1 gamification (XP, combos, streak, badges), sharing, recap, challenge.

## Note on the "locked" cards
**Live Conversation Prep** and **Evening Review** were *Coming Soon* stubs (not
paywalled) from the original v1 spec. They're now shown unlocked too (gated on
`!UNLOCK_ALL`), but the screens themselves are still placeholders — unlocking
them surfaces the stub UI, it doesn't build the features. Decide later whether
they become free features, paid features, or stay stubs.

// Tuning for the "start simple" silence auto-stop (spec Section 11, Q2).
// expo-audio metering is reported in dBFS (negative; 0 = max, ~-160 = silence).
// These thresholds are device-dependent — expect to tune them on real hardware.

/** Metering above this counts as speech. */
export const SILENCE_DBFS = -40;

/** Sustained silence (since last speech) before we auto-stop. */
export const SILENCE_HANG_MS = 2500;

/** Don't auto-stop before this much audio — avoids cutting off a slow start. */
export const MIN_SPEAK_MS = 1500;

/** How often the recording monitor checks duration + metering. */
export const MONITOR_INTERVAL_MS = 200;

// --- Stuck Helper (Feature 1) -------------------------------------------
// If the user freezes right at the start (never gets a word out), surface a
// gentle recovery-phrase hint after a few seconds of continuous silence and
// give them extra time to recover, instead of the normal quick silence stop.

/** Continuous silence (while still frozen) before the hint slides up. */
export const STUCK_HINT_MS = 3000;

/**
 * Continuous silence before we start FETCHING a cue-specific recovery line in
 * the background — earlier than STUCK_HINT_MS so the real hint is usually
 * ready by the time the popup would show. Firing on early silence rather than
 * on every rep keeps this to only the reps where it's actually needed.
 */
export const HINT_PREFETCH_MS = 1200;

/**
 * How long to wait out an all-silence (never-spoke) rep before giving up.
 * Longer than SILENCE_HANG_MS so the hint has time to actually help; well
 * under every mode's hard recording cap.
 */
export const STUCK_GIVEUP_MS = 7000;

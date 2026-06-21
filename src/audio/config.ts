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

import type { Language } from '../store/useAppStore';

// Single source of truth for the LIVE rehearsal partner (the real-time voice
// call). Distinct from PRACTICE_SCENARIOS (which drives the cheat-sheet prep):
// a persona describes how the AI partner *behaves and sounds* in a live call.
//
// `systemPrompt` is the contract the agent worker (Stage 2) hands to the LLM,
// so the app and the server share one definition. The mock adapter (Stage 0)
// only needs `name`, `role`, and `openingLine`; the rest is wired in later
// stages when the real LiveKit/Cartesia pipeline lands.
export interface LivePersona {
  /** The scenario seed this persona plays (matches PRACTICE_SCENARIOS[].seed). */
  seed: string;
  /** Short partner name — shown in bubbles and the "speaking…" indicator. */
  name: string;
  /** The role the partner plays, shown in the call header. */
  role: string;
  /** How the partner behaves. Handed to the LLM server-side (Stage 2). */
  systemPrompt: string;
  /** First thing the partner says, per practice language. */
  openingLine: Record<Language, string>;
  /** Cartesia voice hint; the real voice id is resolved server-side. */
  voiceHint?: string;
}

// v1 hero scenario. We prove the live loop end-to-end here before expanding to
// the rest of the Practice library (Stages 4+).
const JOB_INTERVIEW: LivePersona = {
  seed: 'Job interview',
  name: 'Alex',
  role: 'Hiring manager',
  systemPrompt:
    "You are Alex, a warm but focused hiring manager conducting a job interview. " +
    "Keep your turns short and conversational (1–2 sentences) so the candidate does " +
    "most of the talking. Ask natural follow-up questions, react to what they say, and " +
    "occasionally push gently for specifics. Never coach, correct, or break character — " +
    "you are the interviewer, not a language teacher. Speak like a real person on a call.",
  openingLine: {
    en: "Thanks for making the time. So, to get us started — tell me a bit about yourself.",
    es: 'Gracias por tu tiempo. Para empezar, cuéntame un poco sobre ti.',
  },
  voiceHint: 'calm-professional',
};

// A generic partner so any scenario is at least playable in the mock; the hero
// above is the tuned one. Real personas for the other library scenarios arrive
// alongside the pipeline.
function genericPersona(seed: string): LivePersona {
  const label = seed.trim() || 'a conversation';
  return {
    seed,
    name: 'Partner',
    role: label,
    systemPrompt:
      `You are a friendly conversation partner in this situation: "${label}". ` +
      'Stay in character, keep your turns short and natural, and let the other ' +
      'person do most of the talking. Never coach or correct — just converse.',
    openingLine: {
      en: "Hey! Good to finally talk. Where should we start?",
      es: '¡Hola! Qué bueno hablar por fin. ¿Por dónde empezamos?',
    },
  };
}

const HERO_PERSONAS: LivePersona[] = [JOB_INTERVIEW];

/** The tuned persona for a scenario seed, or a generic partner as a fallback. */
export function getLivePersona(seed: string): LivePersona {
  const key = seed.trim().toLowerCase();
  return HERO_PERSONAS.find((p) => p.seed.toLowerCase() === key) ?? genericPersona(seed);
}

/** True when a scenario has a hand-tuned live persona (v1: Job Interview only). */
export function hasHeroPersona(seed: string): boolean {
  const key = seed.trim().toLowerCase();
  return HERO_PERSONAS.some((p) => p.seed.toLowerCase() === key);
}

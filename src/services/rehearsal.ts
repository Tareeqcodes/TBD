import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { audioUriToBase64 } from '../lib/audioFile';
import { getActiveLanguage, useAppStore, type Language } from '../store/useAppStore';
import { entitled } from '../config/features';
import type { NaturalnessRating } from '../types/feedback';

// Partner dialogue shown when the function is unreachable — in the target
// language (the debrief fallback stays English, since it's an explanation).
const FALLBACK_LINES: Record<Language, { opener: string; didntCatch: string }> = {
  en: {
    opener: "Hi! Thanks for taking the time. So — where should we start?",
    didntCatch: "Sorry, I didn't catch that — could you say it again?",
  },
  es: {
    opener: '¡Hola! Gracias por tu tiempo. Bueno, ¿por dónde empezamos?',
    didntCatch: 'Perdona, no te entendí bien. ¿Lo puedes repetir?',
  },
};

export interface ConvTurn {
  role: 'partner' | 'user';
  text: string;
}

// How hard the AI partner plays the scene — pushes back / raises objections
// (Tough) vs. stays warm and agreeable (Easy). Sent straight to the backend's
// converse() system prompt, so the difference is real, not cosmetic.
export type Difficulty = 'Easy' | 'Realistic' | 'Tough';

export interface ConverseResult {
  user_transcript: string;
  reply: string;
  coach_note: string; // "" = no issue
  better: string; // "" = no issue
  done: boolean;
}

export interface Debrief {
  naturalness_rating: NaturalnessRating;
  moments: { said: string; issue: string; better: string }[];
  summary: string;
  encouragement: string;
}

async function call(body: object): Promise<any | null> {
  if (!isAppwriteConfigured) return null;
  try {
    const { userId, isSubscribed } = useAppStore.getState();
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        ...body,
        language: getActiveLanguage(),
        userId,
        subscribed: entitled(isSubscribed),
      }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    return parsed.status === 'ok' ? parsed : null;
  } catch {
    return null;
  }
}

/** The partner's opening line (no audio). */
export async function openingLine(scenario: string, difficulty?: Difficulty): Promise<string> {
  const res = await call({ action: 'converse', scenario, history: [], difficulty });
  return res?.reply || FALLBACK_LINES[getActiveLanguage()].opener;
}

/** One turn: your spoken reply → transcript + in-character reply + optional coach note. */
export async function converseTurn(args: {
  scenario: string;
  history: ConvTurn[];
  audioUri: string;
  difficulty?: Difficulty;
}): Promise<ConverseResult> {
  let audioBase64 = '';
  try {
    audioBase64 = await audioUriToBase64(args.audioUri);
  } catch {
    // no audio — let the partner ask them to repeat
  }
  const res = await call({
    action: 'converse',
    scenario: args.scenario,
    history: args.history,
    audioBase64,
    difficulty: args.difficulty,
  });
  if (res) {
    return {
      user_transcript: res.user_transcript ?? '',
      reply: res.reply ?? '',
      coach_note: res.coach_note ?? '',
      better: res.better ?? '',
      done: !!res.done,
    };
  }
  return {
    user_transcript: '',
    reply: FALLBACK_LINES[getActiveLanguage()].didntCatch,
    coach_note: '',
    better: '',
    done: false,
  };
}

/** End-of-conversation naturalness debrief over the user's lines. */
export async function debriefConversation(scenario: string, userLines: string[]): Promise<Debrief> {
  const res = await call({ action: 'debrief_conversation', scenario, userLines });
  if (res) {
    return {
      naturalness_rating: res.naturalness_rating ?? 'a_little_off',
      moments: Array.isArray(res.moments) ? res.moments : [],
      summary: res.summary ?? '',
      encouragement: res.encouragement ?? 'Nice work showing up and speaking out loud.',
    };
  }
  return {
    naturalness_rating: 'a_little_off',
    moments: [],
    summary: "We couldn't generate a full debrief this time, but you got the reps in.",
    encouragement: 'Keep practicing — speaking out loud is how it sticks.',
  };
}

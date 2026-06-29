import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { getActiveLanguage, type Language } from '../store/useAppStore';

export interface Cheatsheet {
  starters: string[];
  followups: string[];
  phrases: string[];
}

const FALLBACKS: Record<Language, Cheatsheet> = {
  en: {
    starters: [
      "Thanks for taking the time to meet with me.",
      "I've been looking forward to this.",
      "So, where should we start?",
      "I read a bit about it — it sounds really interesting.",
      "Can I ask what got you into this?",
    ],
    followups: [
      "What's the most challenging part of that?",
      "How did you end up doing this?",
      "What would you do differently?",
      "What does a typical day look like for you?",
      "Is there anything you wish more people knew about it?",
    ],
    phrases: [
      "That makes a lot of sense.",
      "I hadn't thought of it that way.",
      "Could you walk me through that?",
    ],
  },
  es: {
    starters: [
      'Gracias por sacar tiempo para verme.',
      'Tenía muchas ganas de esto.',
      'Bueno, ¿por dónde empezamos?',
      'Leí un poco sobre el tema y suena muy interesante.',
      '¿Te puedo preguntar cómo llegaste a esto?',
    ],
    followups: [
      '¿Qué es lo más difícil de eso?',
      '¿Cómo terminaste dedicándote a esto?',
      '¿Qué harías de otra manera?',
      '¿Cómo es un día normal para ti?',
      '¿Hay algo que te gustaría que la gente supiera de esto?',
    ],
    phrases: [
      'Tiene mucho sentido.',
      'No lo había visto así.',
      '¿Me lo puedes explicar con más detalle?',
    ],
  },
};

// Live Conversation Prep — a scenario-tailored cheat sheet from Claude.
export async function fetchCheatsheet(scenario: string): Promise<Cheatsheet> {
  const fallback = FALLBACKS[getActiveLanguage()];
  if (!isAppwriteConfigured) return fallback;
  try {
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'suggest_cheatsheet', scenario, language: getActiveLanguage() }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.starters) && parsed.starters.length > 0) {
      return {
        starters: parsed.starters,
        followups: parsed.followups ?? [],
        phrases: parsed.phrases ?? [],
      };
    }
  } catch {
    // fall through
  }
  return fallback;
}

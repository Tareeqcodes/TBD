import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { getActiveLanguage } from '../store/useAppStore';

export interface Cheatsheet {
  starters: string[];
  followups: string[];
  phrases: string[];
}

const FALLBACK: Cheatsheet = {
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
};

// Live Conversation Prep — a scenario-tailored cheat sheet from Claude.
export async function fetchCheatsheet(scenario: string): Promise<Cheatsheet> {
  if (!isAppwriteConfigured) return FALLBACK;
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
  return FALLBACK;
}

import type { DrillMode, SessionLength } from '../store/useAppStore';

// Sample seed prompts for the nav shell. The full v1 library (40 Speed Round +
// 40 Sentence Completion, per Section 9) lives in Appwrite's `prompts`
// collection and gets cached client-side after first fetch.
export const SAMPLE_PROMPTS: Record<DrillMode, string[]> = {
  speed_round: [
    'Your thoughts on working from home?',
    'Tell me about your week.',
    "What's something you changed your mind about recently?",
    'Describe a place you find calming.',
    'What would you do with an unexpected free day?',
  ],
  sentence_completion: [
    'The reason I think that is...',
    'Honestly, what I want to say is...',
    'Before I forget, I wanted to ask you about...',
    "The thing is...",
    "What I'm trying to get at is...",
  ],
};

export const PROMPTS_PER_SESSION: Record<SessionLength, number> = {
  quick: 3,
  standard: 5,
};

// Recording cap differs per mode (Section 4).
export const MAX_RECORDING_SECONDS: Record<DrillMode, number> = {
  speed_round: 45,
  sentence_completion: 20,
};

export function getPrompt(mode: DrillMode, index: number): string {
  const list = SAMPLE_PROMPTS[mode];
  return list[index % list.length];
}

// The one demo scenario shown during onboarding (screens 3 + 4).
export const DEMO_SCENARIO = {
  label: '☕  ROLE-PLAY · CAFÉ',
  prompt:
    'The barista got your order wrong. Politely explain the problem and ask them to fix it.',
  maxSeconds: 45,
};

import type { DrillMode, SessionLength } from '../store/useAppStore';

// Prompts are tagged by category/skill-type so adaptive coaching can resurface
// a user's weak category (Phase 3). The full v1 library lives in Appwrite's
// `prompts` collection; this is the seed set.
export type PromptCategory = 'opinion' | 'personal' | 'abstract' | 'template';

export interface PromptDef {
  text: string;
  category: PromptCategory;
}

export const CATEGORY_LABELS: Record<PromptCategory, string> = {
  opinion: 'Opinions',
  personal: 'Personal stories',
  abstract: 'Abstract thinking',
  template: 'Sentence templates',
};

export const PROMPTS: Record<DrillMode, PromptDef[]> = {
  speed_round: [
    { text: 'Your thoughts on working from home?', category: 'opinion' },
    { text: 'Tell me about your week.', category: 'personal' },
    { text: "What's something you changed your mind about recently?", category: 'abstract' },
    { text: 'Describe a place you find calming.', category: 'personal' },
    { text: 'What would you do with an unexpected free day?', category: 'abstract' },
    { text: 'Is it better to be honest or kind?', category: 'opinion' },
    { text: 'Tell me about something you learned recently.', category: 'personal' },
    { text: 'Should phones be allowed in classrooms?', category: 'opinion' },
  ],
  sentence_completion: [
    { text: 'The reason I think that is...', category: 'template' },
    { text: 'Honestly, what I want to say is...', category: 'template' },
    { text: 'Before I forget, I wanted to ask you about...', category: 'template' },
    { text: 'The thing is...', category: 'template' },
    { text: "What I'm trying to get at is...", category: 'template' },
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
  const list = PROMPTS[mode];
  return list[index % list.length].text;
}

export function getPromptCategory(mode: DrillMode, index: number): PromptCategory {
  const list = PROMPTS[mode];
  return list[index % list.length].category;
}

export function promptsByCategory(mode: DrillMode, category: PromptCategory): PromptDef[] {
  const inCategory = PROMPTS[mode].filter((p) => p.category === category);
  return inCategory.length > 0 ? inCategory : PROMPTS[mode];
}

/** Prompt text for a coaching session locked to one category. */
export function getCategoryPrompt(mode: DrillMode, category: PromptCategory, index: number): string {
  const list = promptsByCategory(mode, category);
  return list[index % list.length].text;
}

// The one demo scenario shown during onboarding (screens 3 + 4).
export const DEMO_SCENARIO = {
  label: '☕  ROLE-PLAY · CAFÉ',
  prompt:
    'The barista got your order wrong. Politely explain the problem and ask them to fix it.',
  maxSeconds: 45,
};

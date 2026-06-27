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
    // --- Opinions (take a side, defend it) ---
    { text: 'Your thoughts on working from home?', category: 'opinion' },
    { text: 'Is it better to be honest or kind?', category: 'opinion' },
    { text: 'Should phones be allowed in classrooms?', category: 'opinion' },
    { text: 'Is social media good or bad for friendships?', category: 'opinion' },
    { text: "What's the most overrated thing people praise?", category: 'opinion' },
    { text: 'Should everyone learn to cook?', category: 'opinion' },
    { text: 'Is it ever okay to be a little late?', category: 'opinion' },
    { text: 'Do you think money can buy happiness?', category: 'opinion' },
    { text: 'Are mornings or nights better for getting things done?', category: 'opinion' },
    { text: 'Should kids get an allowance?', category: 'opinion' },
    { text: 'Is it worth paying more for better quality?', category: 'opinion' },
    { text: 'Do first impressions actually matter?', category: 'opinion' },
    // --- Personal stories (concrete, from your life) ---
    { text: 'Tell me about your week.', category: 'personal' },
    { text: 'Describe a place you find calming.', category: 'personal' },
    { text: 'Tell me about something you learned recently.', category: 'personal' },
    { text: 'What did you have for breakfast, and was it any good?', category: 'personal' },
    { text: 'Describe your ideal weekend.', category: 'personal' },
    { text: 'Tell me about a meal you really enjoyed.', category: 'personal' },
    { text: 'What is a small thing that made you smile lately?', category: 'personal' },
    { text: 'Describe the last thing you bought.', category: 'personal' },
    { text: 'Tell me about someone you admire.', category: 'personal' },
    { text: 'What is a hobby you would like to pick up?', category: 'personal' },
    { text: 'Describe your morning routine.', category: 'personal' },
    { text: 'Tell me about a trip you remember well.', category: 'personal' },
    // --- Abstract thinking (no obvious answer — improvise) ---
    { text: "What's something you changed your mind about recently?", category: 'abstract' },
    { text: 'What would you do with an unexpected free day?', category: 'abstract' },
    { text: 'If you could instantly master one skill, what would it be?', category: 'abstract' },
    { text: 'What does a perfect day look like to you?', category: 'abstract' },
    { text: 'Explain how to make a cup of tea to someone who never has.', category: 'abstract' },
    { text: 'What advice would you give your younger self?', category: 'abstract' },
    { text: 'If you ran a small shop, what would it sell?', category: 'abstract' },
    { text: 'How would you spend a surprise bonus?', category: 'abstract' },
    { text: 'What makes a conversation a good one?', category: 'abstract' },
    { text: 'Describe your city to a first-time visitor.', category: 'abstract' },
    { text: 'What would you change about how you spend your time?', category: 'abstract' },
    { text: 'Pitch your favourite film without spoiling it.', category: 'abstract' },
  ],
  sentence_completion: [
    { text: 'The reason I think that is...', category: 'template' },
    { text: 'Honestly, what I want to say is...', category: 'template' },
    { text: 'Before I forget, I wanted to ask you about...', category: 'template' },
    { text: 'The thing is...', category: 'template' },
    { text: "What I'm trying to get at is...", category: 'template' },
    { text: 'If I had to choose, I would say...', category: 'template' },
    { text: 'The way I see it...', category: 'template' },
    { text: 'What surprised me most was...', category: 'template' },
    { text: "To be fair, the other side of it is...", category: 'template' },
    { text: 'My honest first reaction was...', category: 'template' },
    { text: 'The hardest part about that is...', category: 'template' },
    { text: 'What I really appreciate is...', category: 'template' },
    { text: 'Looking back on it, I would...', category: 'template' },
    { text: 'The bottom line for me is...', category: 'template' },
    { text: "What matters most here is...", category: 'template' },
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

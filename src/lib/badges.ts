// Achievement badges tied to the actual skill, not arbitrary participation.

export type BadgeId = 'quick_draw' | 'clean_talker' | 'marathoner' | 'comeback';

export interface BadgeDef {
  id: BadgeId;
  emoji: string;
  title: string;
  description: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'quick_draw', emoji: '⚡', title: 'Quick Draw', description: '10 reps under 1.5s reflex' },
  { id: 'clean_talker', emoji: '🧼', title: 'Clean Talker', description: '5 reps in a row with zero fillers' },
  { id: 'marathoner', emoji: '🏃', title: 'Marathoner', description: 'Reached a 30-day streak' },
  { id: 'comeback', emoji: '💪', title: 'Comeback', description: 'Came back after a broken streak' },
];

export function badgeById(id: BadgeId): BadgeDef | undefined {
  return BADGES.find((b) => b.id === id);
}

// Thresholds used by the store when awarding badges.
export const BADGE_RULES = {
  quickDrawReflexMs: 1500,
  quickDrawCount: 10,
  cleanTalkerStreak: 5,
  marathonDays: 30,
} as const;

import type { IconName } from '../components';

// Single source of truth for the Conversation Prep scenarios. The Practice
// library renders these as cards; tapping one deep-links into the prep screen
// with `seed` as the cheat-sheet generator input (so there's no second picker).
export interface PracticeScenario {
  /** Display title on the card. */
  title: string;
  /** Free-text seed handed to the cheat-sheet generator / live coach. */
  seed: string;
  description: string;
  icon: IconName;
}

export const PRACTICE_SCENARIOS: PracticeScenario[] = [
  {
    title: 'Job Interview',
    seed: 'Job interview',
    description: 'Answer confidently and sound natural under pressure.',
    icon: 'briefcase',
  },
  {
    title: 'Small Talk',
    seed: 'Small talk at a party',
    description: 'Break the ice and keep a casual chat flowing.',
    icon: 'coffee',
  },
  {
    title: 'Disagreeing with a Boss',
    seed: 'Disagreeing with a boss',
    description: 'Push back respectfully without freezing up.',
    icon: 'alert-triangle',
  },
  {
    title: 'Meeting New People',
    seed: 'Meeting new people',
    description: 'Introduce yourself and find common ground.',
    icon: 'users',
  },
  {
    title: 'Networking',
    seed: 'Networking event',
    description: 'Work the room and follow up like a native speaker.',
    icon: 'link',
  },
];

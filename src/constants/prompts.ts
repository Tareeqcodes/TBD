import type { DrillMode, Language, SessionLength } from '../store/useAppStore';

// Prompts are tagged by category/skill-type so adaptive coaching can resurface
// a user's weak category (Phase 3). The full v1 library lives in Appwrite's
// `prompts` collection; this is the seed set, per practice language.
export type PromptCategory = 'opinion' | 'personal' | 'abstract' | 'template';

export interface PromptDef {
  text: string;
  category: PromptCategory;
}

// English-language category labels (app chrome stays English).
export const CATEGORY_LABELS: Record<PromptCategory, string> = {
  opinion: 'Opinions',
  personal: 'Personal stories',
  abstract: 'Abstract thinking',
  template: 'Sentence templates',
};

const EN: Record<DrillMode, PromptDef[]> = {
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
    { text: 'To be fair, the other side of it is...', category: 'template' },
    { text: 'My honest first reaction was...', category: 'template' },
    { text: 'The hardest part about that is...', category: 'template' },
    { text: 'What I really appreciate is...', category: 'template' },
    { text: 'Looking back on it, I would...', category: 'template' },
    { text: 'The bottom line for me is...', category: 'template' },
    { text: 'What matters most here is...', category: 'template' },
  ],
};

const ES: Record<DrillMode, PromptDef[]> = {
  speed_round: [
    // --- Opiniones ---
    { text: '¿Qué opinas del trabajo desde casa?', category: 'opinion' },
    { text: '¿Es mejor ser honesto o amable?', category: 'opinion' },
    { text: '¿Deberían permitirse los móviles en clase?', category: 'opinion' },
    { text: '¿Las redes sociales ayudan o dañan las amistades?', category: 'opinion' },
    { text: '¿Qué cosa crees que está sobrevalorada?', category: 'opinion' },
    { text: '¿Todos deberían aprender a cocinar?', category: 'opinion' },
    { text: '¿Está bien llegar un poco tarde a veces?', category: 'opinion' },
    { text: '¿Crees que el dinero da la felicidad?', category: 'opinion' },
    { text: '¿Rinden más las mañanas o las noches?', category: 'opinion' },
    { text: '¿Deberían los niños recibir una paga semanal?', category: 'opinion' },
    { text: '¿Vale la pena pagar más por mejor calidad?', category: 'opinion' },
    { text: '¿Importan de verdad las primeras impresiones?', category: 'opinion' },
    // --- Historias personales ---
    { text: 'Cuéntame cómo ha ido tu semana.', category: 'personal' },
    { text: 'Describe un lugar que te resulte tranquilo.', category: 'personal' },
    { text: 'Cuéntame algo que hayas aprendido hace poco.', category: 'personal' },
    { text: '¿Qué desayunaste y estaba bueno?', category: 'personal' },
    { text: 'Describe tu fin de semana ideal.', category: 'personal' },
    { text: 'Cuéntame de una comida que disfrutaste mucho.', category: 'personal' },
    { text: '¿Qué pequeña cosa te alegró el día últimamente?', category: 'personal' },
    { text: 'Describe lo último que compraste.', category: 'personal' },
    { text: 'Cuéntame de alguien a quien admiras.', category: 'personal' },
    { text: '¿Qué afición te gustaría empezar?', category: 'personal' },
    { text: 'Describe tu rutina de las mañanas.', category: 'personal' },
    { text: 'Cuéntame de un viaje que recuerdes bien.', category: 'personal' },
    // --- Pensamiento abstracto ---
    { text: '¿Sobre qué has cambiado de opinión últimamente?', category: 'abstract' },
    { text: '¿Qué harías con un día libre inesperado?', category: 'abstract' },
    { text: 'Si pudieras dominar una habilidad al instante, ¿cuál sería?', category: 'abstract' },
    { text: '¿Cómo es para ti un día perfecto?', category: 'abstract' },
    { text: 'Explica cómo preparar un café a alguien que nunca lo ha hecho.', category: 'abstract' },
    { text: '¿Qué consejo le darías a tu yo más joven?', category: 'abstract' },
    { text: 'Si tuvieras una tienda pequeña, ¿qué vendería?', category: 'abstract' },
    { text: '¿Cómo gastarías un bono sorpresa?', category: 'abstract' },
    { text: '¿Qué hace que una conversación sea buena?', category: 'abstract' },
    { text: 'Describe tu ciudad a alguien que la visita por primera vez.', category: 'abstract' },
    { text: '¿Qué cambiarías de cómo usas tu tiempo?', category: 'abstract' },
    { text: 'Recomienda tu película favorita sin destriparla.', category: 'abstract' },
  ],
  sentence_completion: [
    { text: 'La razón por la que pienso eso es...', category: 'template' },
    { text: 'Sinceramente, lo que quiero decir es...', category: 'template' },
    { text: 'Antes de que se me olvide, quería preguntarte sobre...', category: 'template' },
    { text: 'La cosa es que...', category: 'template' },
    { text: 'A lo que me refiero es...', category: 'template' },
    { text: 'Si tuviera que elegir, diría que...', category: 'template' },
    { text: 'Tal como yo lo veo...', category: 'template' },
    { text: 'Lo que más me sorprendió fue...', category: 'template' },
    { text: 'Para ser justos, el otro lado es...', category: 'template' },
    { text: 'Mi primera reacción sincera fue...', category: 'template' },
    { text: 'Lo más difícil de eso es...', category: 'template' },
    { text: 'Lo que de verdad agradezco es...', category: 'template' },
    { text: 'Mirándolo en retrospectiva, yo...', category: 'template' },
    { text: 'Para mí, lo esencial es...', category: 'template' },
    { text: 'Lo que más importa aquí es...', category: 'template' },
  ],
};

export const PROMPTS: Record<Language, Record<DrillMode, PromptDef[]>> = { en: EN, es: ES };

/** All seed prompt texts for a language+mode (used as an offline fallback). */
export function promptTexts(language: Language, mode: DrillMode): string[] {
  return PROMPTS[language][mode].map((p) => p.text);
}

// quick/standard are free; long/deep/marathon are the "Go longer today" Pro
// options (~40s per cue) surfaced from Home's Custom sheet.
export const PROMPTS_PER_SESSION: Record<SessionLength, number> = {
  quick: 3,
  standard: 5,
  long: 8,
  deep: 12,
  marathon: 20,
};

// Recording cap differs per mode (Section 4).
export const MAX_RECORDING_SECONDS: Record<DrillMode, number> = {
  speed_round: 45,
  sentence_completion: 20,
};

// Deterministic Fisher–Yates shuffle of [0..n) from a seed. Same seed ⇒ same
// order, so a session's prompts stay consistent across its reps while varying
// between sessions (each new session passes a fresh random seed).
function seededOrder(n: number, seed: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let s = (seed || 1) >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Pick from a pool by index, shuffled per-session by `seed` (0 = original order). */
export function seededPick<T>(list: T[], index: number, seed: number): T {
  if (!seed || list.length === 0) return list[index % list.length];
  const order = seededOrder(list.length, seed);
  return list[order[index % list.length]];
}

export function getPrompt(language: Language, mode: DrillMode, index: number, seed = 0): string {
  return seededPick(PROMPTS[language][mode], index, seed).text;
}

export function getPromptCategory(
  language: Language,
  mode: DrillMode,
  index: number,
  seed = 0
): PromptCategory {
  return seededPick(PROMPTS[language][mode], index, seed).category;
}

export function promptsByCategory(
  language: Language,
  mode: DrillMode,
  category: PromptCategory
): PromptDef[] {
  const all = PROMPTS[language][mode];
  const inCategory = all.filter((p) => p.category === category);
  return inCategory.length > 0 ? inCategory : all;
}

/** Prompt text for a coaching session locked to one category. */
export function getCategoryPrompt(
  language: Language,
  mode: DrillMode,
  category: PromptCategory,
  index: number,
  seed = 0
): string {
  return seededPick(promptsByCategory(language, mode, category), index, seed).text;
}

// The demo scenario shown during onboarding (screens 3 + 4), in the language
// the user just chose. Language is selected before this step in the flow.
export interface DemoScenario {
  label: string;
  prompt: string;
  maxSeconds: number;
}

export const DEMO_SCENARIOS: Record<Language, DemoScenario> = {
  en: {
    label: 'CAFÉ · ORDERING',
    prompt:
      'The barista asks if you want anything else. Say no politely, and ask where you can sit.',
    maxSeconds: 20,
  },
  es: {
    label: 'CAFÉ · PIDIENDO',
    prompt:
      'El camarero te pregunta si quieres algo más. Di que no con amabilidad y pregunta dónde puedes sentarte.',
    maxSeconds: 20,
  },
};

export function demoScenario(language: Language): DemoScenario {
  return DEMO_SCENARIOS[language] ?? DEMO_SCENARIOS.en;
}

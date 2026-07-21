import type { Language } from '../../store/useAppStore';
import type { Debrief } from '../rehearsal';
import type {
  LiveSession,
  LiveSessionCallbacks,
  LiveSessionConfig,
  LiveSpeaker,
} from './types';

// A fully offline stand-in for the real streaming session. It fires the exact
// same callbacks a LiveKit/Cartesia adapter will, on timers — so the screen and
// the useLiveSession hook can be built and demoed (in Expo Go, no dev build)
// before any provider, account, or key exists. Swapping in the real adapter in
// Stage 3 must not require touching the UI.

interface ScriptTurn {
  user: string;
  partner: string;
}

// Interview-flavoured demo exchange (the v1 hero scenario). Generic enough to
// read fine under the fallback persona too — it's throwaway demo content.
const SCRIPTS: Record<Language, ScriptTurn[]> = {
  en: [
    {
      user: "Sure. I'm a product designer with about five years of experience, mostly in fintech.",
      partner: 'Nice — what drew you to fintech in the first place?',
    },
    {
      user: "Honestly, I like that small design choices can have a big impact on people's money.",
      partner: "That's a good point. Tell me about a project you're proud of.",
    },
    {
      user: 'We redesigned the onboarding flow and cut drop-off by about thirty percent.',
      partner: 'Impressive. What was the hardest part of getting there?',
    },
  ],
  es: [
    {
      user: 'Claro. Soy diseñador de producto con unos cinco años de experiencia, sobre todo en fintech.',
      partner: '¡Qué bien! ¿Qué te atrajo del fintech al principio?',
    },
    {
      user: 'La verdad, me gusta que pequeñas decisiones de diseño puedan tener un gran impacto en el dinero de la gente.',
      partner: 'Buen punto. Cuéntame de un proyecto del que estés orgulloso.',
    },
    {
      user: 'Rediseñamos el flujo de bienvenida y redujimos el abandono en un treinta por ciento.',
      partner: 'Impresionante. ¿Qué fue lo más difícil de lograrlo?',
    },
  ],
};

const MOCK_DEBRIEF: Record<Language, Debrief> = {
  en: {
    naturalness_rating: 'a_little_off',
    summary:
      'You held the conversation well and stayed on topic. A couple of phrasings sounded slightly translated — small tweaks make them land like a native speaker.',
    moments: [
      {
        said: 'have a big impact on',
        issue: 'wrong_collocation',
        better: 'make a big difference to',
      },
      {
        said: 'cut drop-off by about thirty percent',
        issue: 'other',
        better: 'brought drop-off down by about thirty percent',
      },
    ],
    encouragement: 'Strong reps — you spoke in full, confident sentences the whole way through.',
  },
  es: {
    naturalness_rating: 'a_little_off',
    summary:
      'Mantuviste bien la conversación y te quedaste en el tema. Un par de frases sonaron un poco traducidas; con pequeños ajustes suenan más naturales.',
    moments: [
      { said: 'tener un gran impacto en', issue: 'wrong_collocation', better: 'marcar una gran diferencia en' },
    ],
    encouragement: 'Buen trabajo — hablaste con frases completas y seguras todo el tiempo.',
  },
};

let seq = 0;
const uid = (): string => `mock-${Date.now()}-${seq++}`;

export function createMockLiveSession(
  config: LiveSessionConfig,
  cb: LiveSessionCallbacks
): LiveSession {
  const lang: Language = config.language;
  const script = SCRIPTS[lang] ?? SCRIPTS.en;

  const timers = new Set<ReturnType<typeof setTimeout>>();
  let ticker: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  let ended = false;
  let elapsed = 0;
  let turn = 0;
  // Guards the current user turn so its line is finalized exactly once (whether
  // the stream completes on its own or the user taps "stop" first).
  let userTurnFinalized = false;
  const userLines: string[] = [];
  // The partial currently streaming (so a stop can finalize it immediately).
  let streaming: { id: string; speaker: LiveSpeaker; full: string; cancel: () => void } | null = null;

  const after = (ms: number, fn: () => void): void => {
    if (disposed) return;
    const t = setTimeout(() => {
      timers.delete(t);
      if (!disposed) fn();
    }, ms);
    timers.add(t);
  };

  // Emit a line word-by-word as growing partials, then a final. Returns a
  // canceler that finalizes the whole line immediately (used when the user
  // taps "stop" mid-utterance).
  const streamLine = (speaker: LiveSpeaker, full: string, onDone: () => void): void => {
    const id = uid();
    const words = full.split(' ');
    let i = 0;
    let cancelled = false;

    const emit = (): void => {
      if (disposed || cancelled) return;
      i += 1;
      const partial = words.slice(0, i).join(' ');
      cb.onTranscript({ id, speaker, text: partial, final: false });
      if (i >= words.length) {
        cb.onTranscript({ id, speaker, text: full, final: true });
        streaming = null;
        onDone();
      } else {
        after(70, emit);
      }
    };

    streaming = {
      id,
      speaker,
      full,
      cancel: () => {
        cancelled = true;
        cb.onTranscript({ id, speaker, text: full, final: true });
        streaming = null;
      },
    };
    emit();
  };

  const startTicker = (): void => {
    if (ticker) return;
    ticker = setInterval(() => {
      if (disposed || ended) return;
      elapsed += 1;
      cb.onElapsed(elapsed);
      if (elapsed >= config.maxDurationSec) void end();
    }, 1000);
  };

  const partnerSpeaks = (text: string, onDone: () => void): void => {
    cb.onPhase('partner_speaking');
    streamLine('partner', text, () => {
      if (disposed || ended) return;
      cb.onPhase('listening');
      onDone();
    });
  };

  const start = async (): Promise<void> => {
    if (disposed) return;
    cb.onPhase('connecting');
    startTicker();
    after(600, () => partnerSpeaks(config.persona.openingLine[lang], () => {}));
  };

  const beginUserTurn = (): void => {
    if (disposed || ended) return;
    cb.onPhase('user_speaking');
    userTurnFinalized = false;
    // Stream the scripted line as if we were transcribing live speech.
    const line = script[turn]?.user ?? '';
    if (line) {
      streamLine('user', line, () => {
        userTurnFinalized = true;
      });
    } else {
      userTurnFinalized = true;
    }
  };

  const endUserTurn = (): void => {
    if (disposed || ended) return;
    const line = script[turn]?.user ?? '';
    // Finalize the line exactly once: cancel a still-streaming utterance, or
    // emit it if the user stopped before streaming began. If the stream already
    // completed on its own, it's already final — don't emit a duplicate.
    if (streaming && streaming.speaker === 'user') {
      streaming.cancel();
      userTurnFinalized = true;
    } else if (line && !userTurnFinalized) {
      cb.onTranscript({ id: uid(), speaker: 'user', text: line, final: true });
      userTurnFinalized = true;
    }
    if (line) userLines.push(line);

    const reply = script[turn]?.partner;
    turn += 1;

    cb.onPhase('thinking');
    after(900, () => {
      if (disposed || ended) return;
      if (reply) {
        partnerSpeaks(reply, () => {
          // Out of script → let the partner's last question hang; the user can
          // end whenever. (Real sessions run until the cap or the user ends.)
        });
      } else {
        void end();
      }
    });
  };

  const end = async (): Promise<void> => {
    if (disposed || ended) return;
    ended = true;
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    streaming?.cancel();
    cb.onPhase('ended');
    const debrief = MOCK_DEBRIEF[lang] ?? MOCK_DEBRIEF.en;
    // A tiny beat so "ended" paints before the debrief, like a real teardown.
    after(150, () => cb.onEnded(debrief));
  };

  const dispose = (): void => {
    disposed = true;
    timers.forEach(clearTimeout);
    timers.clear();
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    streaming = null;
  };

  return { start, beginUserTurn, endUserTurn, end, dispose };
}

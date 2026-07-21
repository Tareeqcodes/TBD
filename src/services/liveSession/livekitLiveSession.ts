import { AudioSession, registerGlobals } from '@livekit/react-native';
import { Room, RoomEvent } from 'livekit-client';
import type { Debrief } from '../rehearsal';
import { debriefConversation } from '../rehearsal';
import { fetchLiveToken } from './token';
import type { LivePhase, LiveSession, LiveSessionCallbacks, LiveSessionConfig } from './types';

// The REAL streaming transport. Only ever loaded in a dev/production build —
// `createLiveSession` (index.ts) keeps Expo Go on the mock, so the native
// WebRTC module below is never evaluated there. Implements the exact same
// LiveSession contract the mock does, so the screen/hook don't change.

// Set up the WebRTC globals once, at module load (dev build only).
registerGlobals();

// LiveKit Agents publishes the agent's state on this participant attribute.
const AGENT_STATE_ATTR = 'lk.agent.state';

const FALLBACK_DEBRIEF: Debrief = {
  naturalness_rating: 'a_little_off',
  moments: [],
  summary: '',
  encouragement: 'Nice work — you kept the conversation going out loud.',
};

export function createLiveKitSession(
  config: LiveSessionConfig,
  cb: LiveSessionCallbacks
): LiveSession {
  const room = new Room({ adaptiveStream: true });

  let disposed = false;
  let ended = false;
  let elapsed = 0;
  let ticker: ReturnType<typeof setInterval> | null = null;
  // Push-to-talk: true between beginUserTurn/endUserTurn. While the user holds
  // the turn, their state wins over the agent's published state.
  let userSpeaking = false;
  const userLines: string[] = [];

  const setPhase = (p: LivePhase) => {
    if (!disposed && !ended) cb.onPhase(p);
  };

  const applyAgentState = (state: string | undefined) => {
    if (userSpeaking) return;
    if (state === 'speaking') setPhase('partner_speaking');
    else if (state === 'thinking') setPhase('thinking');
    else setPhase('listening');
  };

  const startTicker = () => {
    if (ticker) return;
    ticker = setInterval(() => {
      if (disposed || ended) return;
      elapsed += 1;
      cb.onElapsed(elapsed);
      if (elapsed >= config.maxDurationSec) void end();
    }, 1000);
  };

  room
    .on(RoomEvent.Connected, () => {
      startTicker();
      setPhase('listening');
    })
    .on(RoomEvent.Disconnected, () => {
      void end();
    })
    .on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => {
      const state = participant.attributes?.[AGENT_STATE_ATTR];
      if (state) applyAgentState(state);
    })
    .on(RoomEvent.TranscriptionReceived, (segments, participant) => {
      const isUser = participant?.identity === room.localParticipant.identity;
      const speaker = isUser ? 'user' : 'partner';
      for (const s of segments) {
        cb.onTranscript({ id: s.id, speaker, text: s.text, final: s.final });
        if (isUser && s.final && s.text.trim()) userLines.push(s.text.trim());
      }
    });

  const start = async () => {
    if (disposed) return;
    setPhase('connecting');
    const tok = await fetchLiveToken(config.scenario);
    if (!tok) {
      cb.onError('Live rehearsal is unavailable right now.');
      return;
    }
    try {
      await AudioSession.startAudioSession();
      await room.connect(tok.url, tok.token);
      // Start muted — the agent only hears the user during their turn (PTT).
      await room.localParticipant.setMicrophoneEnabled(false);
    } catch {
      cb.onError('Could not connect to the call.');
    }
  };

  const beginUserTurn = () => {
    if (disposed || ended) return;
    userSpeaking = true;
    setPhase('user_speaking');
    void room.localParticipant.setMicrophoneEnabled(true);
  };

  const endUserTurn = () => {
    if (disposed || ended) return;
    userSpeaking = false;
    void room.localParticipant.setMicrophoneEnabled(false);
    setPhase('thinking');
  };

  const end = async () => {
    if (disposed || ended) return;
    ended = true;
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    cb.onPhase('ended');
    let debrief = FALLBACK_DEBRIEF;
    try {
      debrief = await debriefConversation(config.scenario, userLines);
    } catch {
      // keep fallback
    }
    try {
      await room.disconnect();
    } catch {
      // ignore
    }
    try {
      await AudioSession.stopAudioSession();
    } catch {
      // ignore
    }
    if (!disposed) cb.onEnded(debrief);
  };

  const dispose = () => {
    disposed = true;
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    try {
      room.disconnect();
    } catch {
      // ignore
    }
    try {
      void AudioSession.stopAudioSession();
    } catch {
      // ignore
    }
    room.removeAllListeners();
  };

  return { start, beginUserTurn, endUserTurn, end, dispose };
}

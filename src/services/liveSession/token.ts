import { functions } from '../../lib/appwrite';
import { appwriteConfig, isLiveConfigured } from '../../config/env';
import { getActiveLanguage, useAppStore } from '../../store/useAppStore';

// Fetches a short-lived LiveKit token + ws URL from the `analyze-rep` Appwrite
// function (via its `mint_live_token` action — folded in there to stay within
// the free-tier 2-function limit). The room name and token are minted
// server-side; the client only receives what it needs to join. Returns null
// when live rehearsal isn't configured or the call fails — the LiveKit adapter
// (Stage 3) then refuses to connect and the UI falls back to the turn-based
// Rehearsal screen.
export interface LiveToken {
  url: string;
  token: string;
  room: string;
  identity: string;
}

export async function fetchLiveToken(scenario: string): Promise<LiveToken | null> {
  if (!isLiveConfigured) return null;
  try {
    const { userId } = useAppStore.getState();
    const exec = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'mint_live_token', userId, scenario, language: getActiveLanguage() }),
      false
    );
    const parsed = JSON.parse(exec.responseBody || '{}');
    if (parsed.status === 'ok' && parsed.token && parsed.url) {
      return {
        url: parsed.url,
        token: parsed.token,
        room: parsed.room ?? '',
        identity: parsed.identity ?? '',
      };
    }
  } catch {
    // fall through → null
  }
  return null;
}

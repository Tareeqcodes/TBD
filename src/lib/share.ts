import { Share, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { APP_NAME, APP_SCHEME, INSTALL_URL } from '../constants/brand';
import type { DrillMode } from '../store/useAppStore';

// Capture an off-screen ShareCard view to a 1080×1920 PNG and open the share
// sheet. Falls back to a plain text/link share if image capture isn't available
// (e.g. in Expo Go, where react-native-view-shot's native module is absent —
// image cards need a development build).
export async function shareCard(
  ref: React.RefObject<View | null>,
  fallbackMessage: string
): Promise<void> {
  try {
    if (!ref.current) throw new Error('no card');
    const uri = await captureRef(ref, {
      format: 'png',
      quality: 1,
      width: 1080,
      height: 1920,
      result: 'tmpfile',
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Share',
      });
      return;
    }
    await shareMessage(fallbackMessage);
  } catch {
    await shareMessage(fallbackMessage);
  }
}

export async function shareMessage(message: string): Promise<void> {
  try {
    await Share.share({ message });
  } catch {
    // user dismissed or sharing unavailable — nothing to do
  }
}

// "Challenge a friend": a message + a deep link that opens the app to the same
// prompt (and an install link for recipients who don't have the app yet).
// NOTE: the install URL must point at a real landing page (the future web/
// Lemon Squeezy work) for non-installed recipients to land somewhere useful.
export function buildChallengeMessage(args: {
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  score: number | null;
}): string {
  const deepLink = `${APP_SCHEME}://challenge?mode=${args.mode}&prompt=${args.promptIndex}`;
  const scoreLine =
    args.score != null ? `I scored ${args.score} on this one.` : 'Give it a shot.';
  return [
    `🏆 ${APP_NAME} challenge: "${args.promptText}"`,
    scoreLine,
    'Think you can beat me? Open it here:',
    deepLink,
    `New to ${APP_NAME}? ${INSTALL_URL}`,
  ].join('\n');
}

export async function shareChallenge(args: {
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  score: number | null;
}): Promise<void> {
  await shareMessage(buildChallengeMessage(args));
}

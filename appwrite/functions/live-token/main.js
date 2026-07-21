import crypto from 'crypto';
import { AccessToken } from 'livekit-server-sdk';

// live-token: mints a SHORT-LIVED LiveKit access token so the app can join one
// private, single-use rehearsal room. The LiveKit API secret NEVER leaves the
// server — the client only ever receives this token + the public ws URL.
//
// The app sends { userId, scenario, language }; this returns
//   { status:'ok', token, url, room, identity }.
//
// The room name is generated here (not taken from the client) so users can't
// join each other's calls. `scenario`/`language` ride along as participant
// metadata so the Stage-2 agent worker knows which persona to play.
//
// Required function environment variables:
//   LIVEKIT_URL         — wss://<your-project>.livekit.cloud
//   LIVEKIT_API_KEY     — LiveKit API key
//   LIVEKIT_API_SECRET  — LiveKit API secret
// Optional:
//   LIVE_TOKEN_TTL      — token lifetime, e.g. "10m" (default "10m")

function sanitizeIdentity(userId) {
  const clean = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return clean || `guest_${crypto.randomBytes(6).toString('hex')}`;
}

export default async ({ req, res, log, error }) => {
  const env = process.env;
  try {
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = env;
    if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
      return res.json({ status: 'error', message: 'not_configured' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const identity = sanitizeIdentity(body.userId);
    const scenario = (body.scenario || '').toString().slice(0, 120);
    const language = body.language === 'es' ? 'es' : 'en';
    const room = `rehearsal_${crypto.randomUUID()}`;
    const ttl = env.LIVE_TOKEN_TTL || '10m';

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity,
      ttl,
      // The agent worker (Stage 2) reads this to pick the persona + voice.
      metadata: JSON.stringify({ scenario, language }),
    });
    at.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();
    return res.json({ status: 'ok', token, url: LIVEKIT_URL, room, identity });
  } catch (e) {
    error(`live-token failed: ${e.message}`);
    return res.json({ status: 'error', message: e.message || 'token_failed' });
  }
};

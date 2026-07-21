# `tts` — premium voice, provider-agnostic

Turns text into natural speech and caches it so premium voice stays affordable.
The app calls this via `src/services/speech.ts` (`speak()`), which falls back to
device TTS whenever this function isn't configured — so the app works with or
without it.

## Data flow

```
app ──(text, language, voice)──► /tts ──► [Storage cache hit?] ─yes─► return audioBase64
                                              └─no─► Cartesia ─► store in bucket ─► return audioBase64
app ◄──── audioBase64 ────┘   then: cache to expo-file-system → createAudioPlayer → play
```

Two cache layers: **Storage** (cross-device, in this function) and **on-device**
(`expo-file-system`, in the client). Corrections/prompts repeat, so hit-rate
climbs and per-request cost trends toward zero.

## Deploy

1. Create the function (Node 18+ runtime), entrypoint `main.js`, and give its
   **dynamic API key scope** `files.read` + `files.write`.
2. Create (or reuse) a **Storage bucket** for the cache; note its ID.
3. Set environment variables:

   | var | required | notes |
   |---|---|---|
   | `CARTESIA_API_KEY` | ✅ | Cartesia key (same account as the agent worker) |
   | `ENGLISH_VOICE_ID` | ✅ | Cartesia voice id for English |
   | `SPANISH_VOICE_ID` | ✅ | Cartesia voice id for Spanish |
   | `TTS_BUCKET_ID` | ▲ | cross-device cache bucket (unset = regenerate every time) |
   | `CARTESIA_MODEL` | — | default `sonic-2` |
   | `CARTESIA_VERSION` | — | API version header, default `2024-11-13` |
   | `MAX_TTS_CHARS` | — | cost guard, default `600` |

   Values are in the repo-root `.env` (and this folder's gitignored `.env`).

4. In `app.json` → `expo.extra`, set **`appwriteTtsFunctionId`** to this
   function's ID. That flips `isTtsConfigured` true and the app starts using it.

## Swapping providers

Only `generate()` in `main.js` knows about Cartesia. To move to ElevenLabs /
OpenAI, rewrite that one function to return an mp3 `Buffer`. The cache key, the
Storage layer, the response shape, and the entire app stay untouched — that's
the point of the seam.

## Cost levers

- **Cache** (does most of the work).
- **Lazy generation** — the client only calls this when the user taps "hear it".
- **Gate premium behind Pro** — free users stay on device TTS (a real paywall reason).
- Keep model answers short; use a cheaper voice/model for prompts if desired.

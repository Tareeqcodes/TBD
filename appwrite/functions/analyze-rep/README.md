# analyze-rep (Appwrite Function)

Backend for the speech-trainer drill loop. The app uploads a rep's audio to
Storage and calls this function; it transcribes (OpenAI Whisper) and grades
retrieval speed (Claude `claude-opus-4-8`, structured JSON), then returns
`{ status, transcript, feedback }`. **API keys live here, never in the app.**

## Runtime
- Node 18+ (uses global `fetch` / `FormData` / `Blob`)
- Entrypoint: `main.js`
- Build command: `npm install`

## Required environment variables
| Var | Purpose |
|---|---|
| `OPENAI_API_KEY` | Whisper transcription, and the OpenAI fallback below |
| `ANTHROPIC_API_KEY` | Claude feedback (primary) |
| `AUDIO_BUCKET_ID` | Storage bucket holding rep audio |

### OpenAI fallback (optional)
Every Claude call (rep grading, prompts, cheat sheet, converse, debrief) goes
through one `callStructured()` helper. If Claude errors with a rate limit, an
outage, or "credit balance too low", it retries the SAME request against
OpenAI's Chat Completions API (same `OPENAI_API_KEY` already used for
Whisper — no new secret needed) using the same JSON schema, so the response
shape the app sees never changes. Genuine request bugs (bad schema, etc.)
still surface as errors instead of silently falling back.

| Var | Default | Purpose |
|---|---|---|
| `OPENAI_FALLBACK_MODEL` | `gpt-4o-mini` | Must support `response_format: json_schema` with `strict: true` on your account — verify this against your actual OpenAI account/tier before relying on it. |

Each fallback logs `[<action>] Claude unavailable (...) — falling back to
OpenAI` — check the function's logs if you want to know whether this is
firing (a silent fallback could otherwise hide a Claude billing problem for
weeks).

### Live rehearsal (LiveKit) — for the `mint_live_token` action
The live-token minter is folded into this function (to stay within the free-tier
2-function limit). To enable live voice rehearsal, also set:

| Var | Purpose |
|---|---|
| `LIVEKIT_URL` | `wss://<project>.livekit.cloud` |
| `LIVEKIT_API_KEY` | LiveKit API key |
| `LIVEKIT_API_SECRET` | LiveKit API secret (stays server-side) |
| `LIVE_TOKEN_TTL` | *(optional)* token lifetime, default `10m` |

Values are in the repo-root `.env`. Then flip the app on: set
`"liveRehearsalEnabled": "true"` in `app.json → expo.extra` (drives
`isLiveConfigured`). Until it's `"true"`, the app uses the mock live session.
Without the LiveKit vars, `mint_live_token` returns `not_configured` and the app
falls back gracefully.

`APPWRITE_FUNCTION_API_ENDPOINT` and `APPWRITE_FUNCTION_PROJECT_ID` are injected
by Appwrite. Enable a **dynamic API key** on the function (Settings → "API key")
with `files.read` scope so it can download from Storage — it arrives on the
`x-appwrite-key` header. Alternatively set a static `APPWRITE_API_KEY`.

## Server-side rep cap (spec §6/§8) — cost control
Authoritative free-tier cap; the client cap is bypassable. The app sends the
anonymous `userId` + a `subscribed` flag; the function counts each rep **at
entry, before any paid Whisper/Claude call**, so the cap actually bounds API
spend. Paid users (`subscribed: true`) are exempt. No-ops (allows everything)
until the two env vars are set.

| Var | Default | Purpose |
|---|---|---|
| `USAGE_DATABASE_ID` | — | Database holding the usage collection (can reuse your progress DB) |
| `USAGE_COLLECTION_ID` | — | Usage collection (attributes below) |
| `FREE_REPS_PER_DAY` | `5` | Free reps/day before `rep_limit` |

**Usage collection setup** (Appwrite Console → Databases):
1. Create a collection (e.g. `rep_usage`). Document Security can stay **off** —
   only the function's API key touches it.
2. Attributes: `userId` (String 64), `day` (String 16, `YYYY-MM-DD`),
   `count` (Integer).
3. The function's **dynamic API key** must have **`databases.read` +
   `databases.write`** scopes (Function → Settings → enable the API key with
   those scopes). Then set `USAGE_DATABASE_ID` + `USAGE_COLLECTION_ID` as
   function variables.

When the cap is hit the function returns `{ "status": "rep_limit" }`, which the
app shows as the paywall prompt.

## Deploy (Appwrite CLI)
```bash
appwrite login
# from repo root, or cd into this folder:
appwrite functions create \
  --function-id analyze-rep --name analyze-rep \
  --runtime node-20.0 --entrypoint main.js \
  --commands "npm install" --scopes files.read databases.write databases.read
appwrite functions create-deployment \
  --function-id analyze-rep --code . --activate true
```
Then set the env vars above in the Appwrite console (Function → Settings →
Variables), create a Storage bucket for audio, and put the **project ID**,
**bucket ID**, and **function ID** into the app's `app.json` → `expo.extra`.

## Permissions (until auth lands in Build step 2)
There's no signed-in user yet, so the app calls Appwrite as a **guest**. For the
loop to work now:
- Audio **bucket**: enable *Create* for role **Any** (and *Read* for the
  function's API key / Any).
- **Function**: set Execute access to **Any**.

Tighten both to role **Users** once Appwrite auth is wired in step 2.

## Request / response contract
Request body (JSON): `{ fileId, mode, promptText, userId }`
Response (JSON): one of
- `{ "status": "ok", "transcript": "...", "feedback": { ...Section 6 fields... } | null }`
- `{ "status": "no_speech" }`
- `{ "status": "rep_limit" }`
- `{ "status": "error", "message": "..." }`

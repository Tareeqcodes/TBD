# analyze-rep (Appwrite Function)

Backend for the speech-trainer drill loop. The app uploads a rep's audio to
Storage and calls this function; it transcribes (OpenAI Whisper) and grades
retrieval speed (Claude `claude-opus-4-8`, structured JSON), then returns
`{ status, transcript, feedback }`. **API keys live here, never in the app.**

## Runtime
- Node 18+ (uses global `fetch` / `FormData` / `Blob`)
- Entrypoint: `src/main.js`
- Build command: `npm install`

## Required environment variables
| Var | Purpose |
|---|---|
| `OPENAI_API_KEY` | Whisper transcription |
| `ANTHROPIC_API_KEY` | Claude feedback |
| `AUDIO_BUCKET_ID` | Storage bucket holding rep audio |

`APPWRITE_FUNCTION_API_ENDPOINT` and `APPWRITE_FUNCTION_PROJECT_ID` are injected
by Appwrite. Enable a **dynamic API key** on the function (Settings → "API key")
with `files.read` scope so it can download from Storage — it arrives on the
`x-appwrite-key` header. Alternatively set a static `APPWRITE_API_KEY`.

## Optional — server-side rep cap (spec §6/§8)
Authoritative free-tier cap; the client cap is bypassable. No-ops until set
**and** a `userId` is passed (wired with auth in Build step 2).
| Var | Default | Purpose |
|---|---|---|
| `USAGE_DATABASE_ID` | — | Database holding the usage collection |
| `USAGE_COLLECTION_ID` | — | Collection with attributes: `userId` (string), `day` (string `YYYY-MM-DD`), `count` (integer) |
| `FREE_REPS_PER_DAY` | `5` | Free reps before the paywall |

## Deploy (Appwrite CLI)
```bash
appwrite login
# from repo root, or cd into this folder:
appwrite functions create \
  --function-id analyze-rep --name analyze-rep \
  --runtime node-20.0 --entrypoint src/main.js \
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

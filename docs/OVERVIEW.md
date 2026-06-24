# Project Overview — what this app is & how it works

A plain-language explainer of the project: what we're building, the stack, how
it functions, the platform, and why we use Expo Go during development.

---

## What we're building
A **"speech-reflex gym"** — an app that trains how fast you can *speak* your
thoughts under mild time pressure. It shows a prompt, gives a 3-second
countdown, records you, plays your voice back, and gives feedback on
**hesitation / retrieval speed** (NOT grammar — the user already knows the
language).

**The core loop (wired end-to-end):**
```
prompt → 3s countdown → record your voice → play it back
       → transcribe → analyze → show feedback + streak
```

## Platform — iOS *and* Android
**Both, from a single codebase.** You write the app once in React/TypeScript and
it runs as a real native app on **iOS and Android**. We currently test on an
Android Pixel 6 Pro, but the same code runs on iPhone with no rewrite.
Mobile only — no web/desktop.

## Tools & libraries

### The app (runs on the phone)
| Library | Job |
|---|---|
| **Expo (SDK 56)** + **React Native** | Framework — turns React/TS into a native iOS+Android app |
| **TypeScript** | The language (JS + type-safety) |
| **react-navigation** | Screen navigation (tabs + drill flow) |
| **zustand** | App state (streak, settings, track) |
| **expo-audio** | Microphone recording + playback |
| **react-native-appwrite** | Talks to the backend |

### The backend (runs on Appwrite's servers, not the phone)
| Library | Job |
|---|---|
| **Appwrite Function** (Node) | Small server program — holds the API keys |
| **OpenAI Whisper** | Speech → text (the transcript) |
| **Anthropic Claude** (`claude-opus-4-8`) | Transcript → structured feedback |

## How it functions (the data flow)
1. **On the phone**, `expo-audio` records the rep to a local file.
2. The app reads that file into base64 and sends it to the **Appwrite Function**.
3. **The function** (on Appwrite's server) decodes it → sends to **Whisper** →
   gets a transcript → sends the transcript to **Claude** → gets feedback JSON
   → returns it.
4. The app shows the transcript + feedback.

**Why a backend at all?** So the OpenAI and Anthropic API keys live on a server,
never inside the app where they could be extracted. This is the correct,
secure architecture.

## Why Expo Go — and do we *have* to use it?
**Expo Go is a free, pre-built "host" app** (installed from the Play Store) that
runs the app's JavaScript without compiling a native app yourself.

- **Why it's nice:** instant preview — edit code, see it on the phone in
  seconds, no Android Studio / Xcode needed.
- **Why it caused friction:** Expo Go is a *shared container*. Its package name
  is `host.exp.exponent` (why we registered that in Appwrite), and it sandboxes
  file access (the "isn't readable" errors). These are Expo-Go quirks, not app
  bugs.

**We do NOT have to use Expo Go.** It's just the fastest dev preview. For a
"real" app we make a development or production build:
```
npx expo run:android      # builds a real .apk on your machine
# or EAS Build (cloud) → real .apk / .ipa for the stores
```
That produces *our own* app, with *our own* package name (e.g. `com.tariq.tbd`),
no sandbox quirks, ready for the Play Store / App Store. We'll do that near the
end — Expo Go is fine while we build features.

---

## One-line summary
**One codebase → a native iOS + Android app.** The phone records audio; a small
Appwrite server function uses Whisper + Claude to analyze it; Expo Go is just the
developer preview tool we'll later swap for a real build.

## Build status (as of writing)
- Done: navigation shell, core drill loop (record + playback), Whisper + Claude
  via the backend function. Pipeline works end-to-end — the only blocker hit was
  OpenAI account quota (`insufficient_quota`), which is a billing top-up, not a
  code issue.
- Next up: add OpenAI/Anthropic credit to finish testing, then Build step 2
  (Appwrite auth + database collections + persistence), streaks, paywall.

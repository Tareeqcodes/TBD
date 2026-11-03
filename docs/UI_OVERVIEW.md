# Parlance — UI/UX Design Brief (current state, for design feedback)

> Paste this into an AI/design tool to get redesign feedback. It describes what
> the app is, its current visual system, every screen, the interaction patterns,
> and the rough edges I'd most like critiqued.

---

## 1. What the app is (context for the reviewer)

**Parlance** is a mobile app (iOS + Android, React Native) that helps **fluent**
English speakers sound **more natural** when they talk — fixing word-pairing /
collocation habits ("do a decision" → "make a decision", "open my system" →
"turn on my computer"), not grammar. You speak out loud into the phone; it
transcribes you and gives **naturalness feedback** — the core value is *"here's
a more natural way to say that."*

There's a **gamification layer** (XP, levels, streaks, combos, badges) as the
habit/retention engine, but feedback now **leads with naturalness** and treats
speed/score as secondary.

**Target users:** advanced bilingual/ESL speakers who freeze or sound
"translated" in live conversation. Tone should feel like a **supportive coach**,
not a test. Goals for the redesign: **more modern, friendlier, easier to use,
less cluttered.**

**Core loop:** prompt → speak → playback → naturalness feedback → streak/XP.

---

## 2. Current visual system

**Theme:** light, single accent. Feels clean but a bit generic/flat right now.

- **Background:** white `#FFFFFF`
- **Cards / surfaces:** very light lavender-gray `#F5F4FB`, with hairline borders `#E7E5F1`
- **Accent (primary):** indigo/purple `#534AB7`; soft accent fill `#EEEDFE`; text-on-accent white
- **Text:** deep indigo ink `#231F47` (primary), `#5C5878` (muted), `#9A97AD` (faint)
- **Semantic:** success green `#0F6E56` on `#E1F5EE`; warning amber `#BA7517` on `#FAEEDA`; "record"/error red `#DB4F57`
- **Radius:** 8 / 14 / 22 / pill. **Spacing scale:** 4 / 8 / 16 / 24 / 32 / 48.
- **Type scale:** Display 32/700, Title 23/700, Heading 18/600, Body 15/400, Label 14/600, Caption 12/400. **System font only** (no custom typeface).
- **Iconography:** emoji only (🔥 ⚡ 🗣️ 🎤 🎯), no icon set.

**Reusable components:** Screen (safe-area wrapper), Button (solid-accent primary
/ outlined secondary / ghost), Card (icon + title + subtitle, optional "locked"
state), Tag (small uppercase pill), AppText (typed text), ShareCard (off-screen
1080×1920 branded image for sharing).

---

## 3. Screens

### Onboarding (6 full-screen steps, no tab bar)
1. **Welcome** — a 3-segment progress bar up top, big headline *"Practice speaking English, out loud."*, a sub-line, and one primary button *"🎙 Try one — free."*
2. **Enable mic** — a rounded purple icon tile (🎙️) centered, title, explainer, *"Allow microphone."*
3. **First scenario** — a "YOUR FIRST SCENARIO" pill, a left-accent-border card with a café role-play prompt, a circular countdown ring showing "3", *"▶ Start speaking."*
4. **Your result** — "YOUR RESULT" pill, a green "✓ You got the message across" box, two small stat tiles (Naturalness / Pace), an "A MORE NATURAL WAY TO SAY IT" box, then *"Save my progress"* / "Maybe later."
5. **What's your focus?** — three tappable cards with icon tiles (💬 Everyday / 💼 Work / ✈️ Travel) + chevrons, *"✓ Start practicing."*
6. **Which sounds more like you?** — two big choice cards ("Fluent, but I freeze" / "I freeze under pressure").

### Home (bottom tab) — "Daily Ritual Dashboard"
Top row: a "TODAY" pill + title *"Your daily ritual"* on the left, a streak chip (🔥 + number, flame grows at 7/30 days) on the right. Then, stacked vertically:
- An **XP / Level bar** card ("Level 3 · 240/500 XP" + progress bar).
- Conditionally: a **recap card** ("Your week in review is ready 🎁"), a **streak-at-risk** amber banner, a **coach card** (suggests practicing your weak category).
- Three **ritual cards** (icon + title + subtitle): ☀️ Morning Warm-up (active), 🗣️ Live Conversation Prep, 🌙 Evening Review.
- A secondary **"Ad-hoc practice"** button at the bottom.
> *This screen can get long/busy when several conditional cards stack.*

### Progress (bottom tab)
Title "Progress" → two stat cards (Current streak / Longest) → a **5-week heatmap** (35 squares, filled = practiced, today outlined) → a **"COACHING" insights** list (named patterns like "You lean on 'like'…") → a **"🎧 Hear your progress"** button (before/after voice comparison) → a **Badges grid** (earned vs locked 🔒).

### Settings (bottom tab)
Sectioned list: **Framing** (two toggles), **Countdown** (a 2/3/4/5s segmented control), **Prompts** (a "Read prompts aloud" toggle), and a dev "Reset onboarding."

### Drill Session (the recording screen)
A "PROMPT 1 OF 3" pill, an optional coaching banner, the **prompt text large and centered**, a circular **countdown ring** (3→2→1) that becomes a **recording state** (red dot + "Recording" + timer + a live input-level meter bar), and a primary **"Done speaking"** button.

### Feedback (the result screen — most important, naturalness-led)
Top: a **playback** button for your own recording. Then the hero:
- **NATURALNESS card** (the first thing you read): a big colored rating ("A little off"), a **"🔧 2 phrasings to fix"** chip, an **"A MORE NATURAL WAY TO SAY IT"** box, and a short **"said → better"** issues list.
- Encouragement note; a rare **"💡 Coach" tip** card.
- **Celebration banners** (XP gained, combos, new personal bests, badges) — animated in.
- A **demoted "supporting stats" card**: Fluency score + three small dials (Reflex / Flow / Smoothness) + "+XP".
- **Share / Challenge** buttons.
- **Transcript** ("WHAT YOU SAID") with flagged phrases highlighted inline (amber) and fillers (red).
- Bottom: "Try this prompt again" + "Next prompt".
> *This screen is information-dense — lots of stacked cards. Hierarchy is correct now (naturalness first) but it could feel lighter/cleaner.*

### Session Summary (shareable)
A big "✓ Session done", two **hero tiles** (🗣️ Naturalness read + 🔧 "phrasings to fix" count), a tiny secondary row (fastest reflex / avg fluency), a 🔥 streak banner, any **earned-badge** rows, **Share** + "Back to dashboard."

### Live Conversation Prep
Scenario chips + a free-text "describe your situation" field → **"✨ Build my cheat sheet"** (generates starters / follow-up questions / handy phrases as cards) and **"🎙 Rehearse with a live coach."**

### Rehearsal (live coach — chat UI)
A scenario pill, a **scrolling chat**: partner bubbles (left, surface), your bubbles (right, accent), and full-width **"💡 Coach"** bubbles that appear only when you phrase something unnaturally. A "…" typing indicator. Bottom bar: a big **mic button** (tap to talk / "⏹ Stop & send" / spinner while thinking) + "End & get feedback." Ends with an inline **debrief card**.

### Others
- **Recap** (modal): "YOUR WEEK IN REVIEW" + a grid of stats (phrasings learned, days practiced, reps, fastest reflex, etc.) + "Share my week."
- **Evening Review:** an intro + "▶ Start practice" (reactive conversational curveballs).
- **Before/After:** play an early vs recent rep side by side.
- **Paywall** (currently disabled in dev): benefits list + "Go unlimited."

---

## 4. Interaction patterns
- **Bottom tab bar** (Home / Progress / Settings) with emoji icons.
- Drill/feedback/summary are a **pushed stack** above the tabs; modals for Recap.
- Primary actions = solid purple full-width buttons; lots of **stacked cards** with hairline borders on white.
- Animations are minimal (a spring fade/scale on feedback celebration chips). No haptics, no transitions between states beyond default navigation.

---

## 5. What I'd most like feedback on
1. **Modernizing the look** — it's clean but flat/generic (system font, one flat accent, lots of same-weight cards). How to make it feel premium and distinctive without clutter? (Type pairing, depth/shadow, color accents, illustration/iconography.)
2. **Reducing density** — Home and Feedback stack many cards. How to simplify the hierarchy / progressive-disclose so the eye lands on the one thing that matters.
3. **Making the recording moment feel great** — the core action is speaking; the record screen + mic button could feel more delightful/alive (waveforms, motion, haptics).
4. **A real visual identity** — currently emoji-only icons, placeholder purple, no mascot/voice. What identity would suit a friendly, modern speaking coach?
5. **Onboarding polish** — is the 6-step flow the right shape, and does it sell the "sound natural" value fast enough?

**Constraints:** React Native (Expo). Prefer no heavy custom-native dependencies. A custom font + an icon set (e.g. Lucide/Phosphor) + subtle motion are all fair game.






When you DO need a fresh APK
If you change anything native (permissions, native module, icon/name, config plugin) or you just want a clean installer with everything baked in:


eas build -p android --profile preview

when you need to build new apk for andriod 
eas build -p android --profile production --auto-submit


// Local-only phrasing memory (Phase 2). A lightweight tally of the unnatural
// phrases the user has produced, kept in the Zustand store (persisted like
// repLog, capped at 100). No Appwrite. All user-facing copy lives here so the
// tone stays consistent: encouraging, never auditing — no raw counts in prose.

export interface PhrasingMemory {
  said: string;
  natural: string;
  issueType: string;
  count: number;
  lastSeen: string; // ISO
  fixedCount: number;
  // Set when the item is backed by the server phrasing store (source of truth).
  serverId?: string;
  nextDueAt?: string; // ISO — when this phrasing is next due for spaced review
  status?: 'learning' | 'review' | 'owned';
}

/** True when a phrasing is due for spaced review (nextDueAt in the past). */
export function isDue(p: PhrasingMemory, now: number = Date.now()): boolean {
  return !!p.nextDueAt && new Date(p.nextDueAt).getTime() <= now;
}

/** Phrasings due for review now, most-overdue first. */
export function duePhrasings(phrasings: PhrasingMemory[], limit = 8): PhrasingMemory[] {
  const now = Date.now();
  return phrasings
    .filter((p) => p.natural && isDue(p, now))
    .sort((a, b) => (a.nextDueAt ?? '').localeCompare(b.nextDueAt ?? ''))
    .slice(0, limit);
}

/** A rep's naturalness issue (structural — matches RepFeedback's issues). */
export interface RepIssue {
  said: string;
  issue: string;
  better: string;
}

/** What changed this rep, for session-level surfacing. */
export interface SessionPhrasingChange {
  said: string;
  kind: 'seen' | 'fixed';
  count: number;
}

export interface RepPhrasingChange {
  seenAgain: { said: string; count: number }[];
  fixed: { said: string }[];
}

const MAX_ITEMS = 100;

/** Lowercase, strip punctuation, collapse whitespace. Unicode-aware. */
export function normalizePhrase(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Robust dedup key (Phase 3): normalizePhrase minus articles (en + es), so
// "do a mistake" / "do the mistake" collapse to one item. Must stay identical
// to the server's phraseKey (analyze-rep/main.js) so both dedup the same way.
const ARTICLES = new Set([
  'a', 'an', 'the',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del',
]);
export function phraseKey(s: string): string {
  return normalizePhrase(s)
    .split(' ')
    .filter((w) => w && !ARTICLES.has(w))
    .join(' ');
}

// Fold one rep's issues into the memory. Rules (per spec):
//  - Each issue: match on normalized `said`; found → count++ + lastSeen; else add.
//  - fixedCount++ on an existing item ONLY when its issueType is present in THIS
//    rep's issues AND its phrase did NOT appear this rep. A clean rep (no issues)
//    never touches fixedCount — no opportunity means no credit.
export function applyRepToPhrasings(
  prev: PhrasingMemory[],
  issues: RepIssue[],
  now: string,
  cap: number = MAX_ITEMS
): { next: PhrasingMemory[]; change: RepPhrasingChange } {
  const change: RepPhrasingChange = { seenAgain: [], fixed: [] };
  const cleanIssues = issues.filter((i) => phraseKey(i.said));
  const repSaids = new Set(cleanIssues.map((i) => phraseKey(i.said)));
  const repTypes = new Set(cleanIssues.map((i) => i.issue).filter(Boolean));

  let next = prev.map((p) => ({ ...p }));

  // fixedCount: existing items of a type that showed up this rep, but avoided.
  if (repTypes.size > 0) {
    for (const item of next) {
      if (repTypes.has(item.issueType) && !repSaids.has(phraseKey(item.said))) {
        item.fixedCount += 1;
        change.fixed.push({ said: item.said });
      }
    }
  }

  // counts: add or bump this rep's issues.
  for (const iss of cleanIssues) {
    const said = iss.said.trim();
    const norm = phraseKey(said);
    const existing = next.find((p) => phraseKey(p.said) === norm);
    if (existing) {
      existing.count += 1;
      existing.lastSeen = now;
      if (iss.better) existing.natural = iss.better;
      if (existing.count > 1) change.seenAgain.push({ said: existing.said, count: existing.count });
    } else {
      next.push({
        said,
        natural: iss.better || '',
        issueType: iss.issue || 'other',
        count: 1,
        lastSeen: now,
        fixedCount: 0,
      });
    }
  }

  // Cap at `cap`, dropping the least-recently-seen items.
  if (next.length > cap) {
    next.sort((a, b) => (a.lastSeen < b.lastSeen ? -1 : a.lastSeen > b.lastSeen ? 1 : 0));
    next = next.slice(next.length - cap);
  }

  return { next, change };
}

// Phrases still tripping the user up: seen notably more than they've been
// avoided. Sorted by how "unfixed" they are (most slippery first). Shared by the
// Phrasebook list and the "Drill your slippery phrases" session.
export function slipperyPhrasings(
  phrasings: PhrasingMemory[],
  limit = 8
): PhrasingMemory[] {
  return phrasings
    .filter((p) => p.natural && p.count - p.fixedCount >= 2)
    .sort((a, b) => b.count - b.fixedCount - (a.count - a.fixedCount))
    .slice(0, limit);
}

const byRecent = (a: PhrasingMemory, b: PhrasingMemory) =>
  a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0;

// Home line: prefer a positive (clean) message, else the most-repeated watch
// item, ties broken by most-recently-seen. Null when nothing notable.
export function homePhrasingMessage(phrasings: PhrasingMemory[]): string | null {
  const clean = phrasings.filter((p) => p.fixedCount >= 2).sort(byRecent);
  if (clean.length) return `You've been clean on '${clean[0].said}' — nice work.`;

  const watch = phrasings
    .filter((p) => p.count >= 2)
    .sort((a, b) => (b.count - a.count) || byRecent(a, b));
  if (watch.length) return `Watch: '${watch[0].said}' has come up a few times — you've got this one.`;

  return null;
}

// Session Summary line: same tie-break over what changed THIS session.
export function sessionPhrasingMessage(changes: SessionPhrasingChange[]): string | null {
  const fixed = changes.filter((c) => c.kind === 'fixed');
  if (fixed.length) return `You didn't slip on '${fixed[fixed.length - 1].said}' this session.`;

  const seen = changes
    .filter((c) => c.kind === 'seen')
    .sort((a, b) => b.count - a.count);
  if (seen.length) {
    return `'${seen[0].said}' showed up again — you're getting familiar with this one.`;
  }
  return null;
}

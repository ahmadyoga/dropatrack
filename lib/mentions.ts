import type { ChatMention } from './types';

export const BOT_USER_ID = 'bot_gemini';
export const BOT_NAME = 'Gemini';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Split text into plain and @mention parts. Longest name wins, so "Lele 89" isn't cut to "Lele 8". */
export function splitMentions(text: string, names: string[]): { text: string; name: string | null }[] {
  const known = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (known.length === 0) return [{ text, name: null }];
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])@(${known.map(escapeRegex).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  const parts: { text: string; name: string | null }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), name: null });
    parts.push({ text: m[0], name: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), name: null });
  return parts;
}

/** The people actually tagged in a message. */
export function findMentions(text: string, people: ChatMention[]): ChatMention[] {
  const tagged = new Set(
    splitMentions(text, people.map((p) => p.username)).flatMap((p) => (p.name ? [p.name.toLowerCase()] : []))
  );
  return people
    .filter((p) => tagged.has(p.username.toLowerCase()))
    .map(({ user_id, username }) => ({ user_id, username }));
}

export const mentionsBot = (text: string) => splitMentions(text, [BOT_NAME]).some((p) => p.name);

/** Mentions from a stored message. The payload is client-written, so check its shape. */
export function readMentions(payload: unknown): ChatMention[] {
  const list = (payload as { mentions?: unknown } | null | undefined)?.mentions;
  if (!Array.isArray(list)) return [];
  return list.filter((m): m is ChatMention => typeof m?.user_id === 'string' && typeof m?.username === 'string');
}

/** The "@que" being typed right before the caret, or null. Names contain spaces, so the query may too. */
export function activeMention(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[1].length - 1, query: m[1] } : null;
}

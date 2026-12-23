import { describe, expect, it } from 'vitest';
import { activeMention, findMentions, mentionsBot, readMentions, splitMentions } from './mentions';

const people = [
  { user_id: 'a', username: 'Lele Toxic 8' },
  { user_id: 'b', username: 'Lele Toxic 89' },
  { user_id: 'c', username: 'x.*(y' },
];

describe('mentions', () => {
  it('tags the full name, not a shorter one that prefixes it', () => {
    expect(findMentions('oi @Lele Toxic 89, sini', people).map((p) => p.user_id)).toEqual(['b']);
  });
  it('treats regex characters in names literally', () => {
    expect(findMentions('@x.*(y halo', people).map((p) => p.user_id)).toEqual(['c']);
    expect(findMentions('@xzz(y halo', people)).toEqual([]);
  });
  it('keeps all the text when splitting', () => {
    const parts = splitMentions('a @Lele Toxic 8 b', ['Lele Toxic 8']);
    expect(parts.map((p) => p.text)).toEqual(['a ', '@Lele Toxic 8', ' b']);
  });
  it('calls the bot only on a real tag', () => {
    expect(mentionsBot('@gemini lagu galau dong')).toBe(true);
    expect(mentionsBot('me@gemini.com')).toBe(false);
    expect(mentionsBot('@geminian')).toBe(false);
    expect(mentionsBot('gemini')).toBe(false);
  });
  it('finds the tag being typed, spaces included', () => {
    expect(activeMention('hai @Lele To', 12)).toEqual({ start: 4, query: 'Lele To' });
    expect(activeMention('me@mail', 7)).toBeNull();
  });
  it('ignores malformed stored mentions', () => {
    expect(readMentions({ mentions: [null, 3, { user_id: 'a' }, people[0]] })).toEqual([people[0]]);
    expect(readMentions(null)).toEqual([]);
  });
});

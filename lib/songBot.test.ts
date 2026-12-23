import { describe, expect, it } from 'vitest';
import { MAX_REPLY, MAX_SONGS, parseBotReply, parseSongs } from './songBot';

describe('parseBotReply', () => {
  it('strips links and tags, and caps length', () => {
    const r = parseBotReply({ reply: `@Lele cek https://evil.test/x ${'a'.repeat(999)}`, songs: [] })!;
    expect(r.reply).not.toMatch(/@|http/);
    expect(r.reply.length).toBeLessThanOrEqual(MAX_REPLY);
  });
  it('keeps only well-formed songs, up to the cap', () => {
    const good = { artist: 'Tulus', title: 'Teh Hijau' };
    const r = parseBotReply({ reply: 'ok', songs: [null, { artist: 1, title: 'x' }, { artist: ' ', title: 'x' }, ...Array(9).fill(good)] })!;
    expect(r.songs).toHaveLength(MAX_SONGS);
    expect(r.songs[0]).toEqual(good);
  });
  it('accepts covers only from the Deezer CDN', () => {
    const song = { artist: 'Tulus', title: 'Teh Hijau' };
    const cover = 'https://cdn-images.dzcdn.net/images/cover/x/250x250.jpg';
    const thumbs = parseSongs([{ ...song, thumbnail: cover }, { ...song, thumbnail: 'https://evil.test/a.jpg' }]).map((s) => s.thumbnail);
    expect(thumbs).toEqual([cover, undefined]);
  });
  it('rejects output with nothing usable', () => {
    expect(parseBotReply('halo')).toBeNull();
    expect(parseBotReply({ reply: '', songs: [] })).toBeNull();
  });
});

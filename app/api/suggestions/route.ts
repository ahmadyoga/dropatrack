import { NextRequest } from 'next/server';
import { generateGeminiJson } from '@/lib/gemini';
import { parseSongs } from '@/lib/songBot';

// Given recent queue titles, ask Gemini for similar songs as {artist, title}.

export async function POST(request: NextRequest) {
  let titles: string[] = [];
  let count = 5;
  try {
    const body = await request.json();
    titles = Array.isArray(body.titles) ? body.titles.filter((t: unknown) => typeof t === 'string') : [];
    if (typeof body.count === 'number') count = Math.min(Math.max(body.count, 1), 10);
  } catch {
    return Response.json({ error: 'Invalid body' }, { status: 400 });
  }

  if (titles.length === 0) {
    return Response.json({ error: 'No titles provided' }, { status: 400 });
  }

  const prompt =
    `You are a music recommendation engine. The list below is every song already ` +
    `played or queued in this room — treat it as the room's taste profile. ` +
    `Suggest ${count} more songs with a similar vibe, genre, era, and language/region. ` +
    `Favor songs by different but related artists over more songs by the same artist. ` +
    `Only suggest real, findable songs by real artists. ` +
    `Do NOT suggest any song in the list, nor obvious duplicates/alternate versions of them. ` +
    `Do not suggest DJ remixes, mixes, or compilations.\n\nAlready in the room:\n` +
    titles.map((t) => `- ${t}`).join('\n');

  const result = await generateGeminiJson({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.9,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { artist: { type: 'STRING' }, title: { type: 'STRING' } },
          required: ['artist', 'title'],
        },
      },
    },
  });

  return Response.json({ songs: result.status === 'ok' ? parseSongs(result.data, count) : [] });
}

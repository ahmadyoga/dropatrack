import { createHmac } from 'node:crypto';
import { NextRequest, after } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateGeminiJson } from '@/lib/gemini';
import { BOT_NAME, BOT_USER_ID, mentionsBot } from '@/lib/mentions';
import { buildBotRequest, parseBotReply, parseSongs } from '@/lib/songBot';
import type { ChatMessage, SongRec } from '@/lib/types';
import { newestPageForDisplay } from '@/lib/chatPaging';

// Server-side Supabase client (uses service role for direct DB access)
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// Room for the bot reply that runs after the response (two keys x 12s timeout).
export const maxDuration = 30;

/** Takes one slot from the bot's limits. Fails closed: no answer from the DB, no Gemini call. */
async function claimBotCall(request: NextRequest, roomId: string, userId: string): Promise<string> {
  const secret = process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY;
  if (!secret) return 'unavailable';
  const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const { data, error } = await supabase.rpc('claim_bot_call', {
    p_room_id: roomId,
    p_user_id: userId,
    p_ip_hash: createHmac('sha256', secret).update(ip).digest('hex'),
  });
  if (error) {
    console.error('Bot limit check failed:', error.message);
    return 'unavailable';
  }
  return data;
}

/** Best effort: a song without a cover still gets a card. */
async function withCover(song: SongRec): Promise<SongRec> {
  try {
    const q = encodeURIComponent(`${song.artist} ${song.title}`);
    const res = await fetch(`https://api.deezer.com/search?limit=1&q=${q}`, { signal: AbortSignal.timeout(3000) });
    return { ...song, thumbnail: (await res.json())?.data?.[0]?.album?.cover_medium };
  } catch {
    return song;
  }
}

// Only the request, the message it replies to, song titles and the bot's own
// earlier picks go to Gemini. Other people's chat and all usernames stay here.
async function replyAsBot(asked: ChatMessage) {
  const [{ data: songs }, { data: earlier }] = await Promise.all([
    supabase.from('queue_items').select('title').eq('room_id', asked.room_id)
      .order('created_at', { ascending: false }).limit(20),
    supabase.from('chat_messages').select('payload').eq('room_id', asked.room_id).eq('user_id', BOT_USER_ID)
      .order('created_at', { ascending: false }).limit(3),
  ]);

  const repliedTo = asked.reply_snippet?.message;
  const result = await generateGeminiJson(buildBotRequest({
    request: asked.message,
    repliedTo: typeof repliedTo === 'string' ? repliedTo.slice(0, 500) : undefined,
    roomSongs: (songs || []).map((s) => String(s.title).slice(0, 120)),
    previousSongs: (earlier || []).flatMap((m) => parseSongs(m.payload?.songs))
      .map(({ artist, title }) => ({ artist, title })),
  }));

  const answer = result.status === 'ok' ? parseBotReply(result.data) : null;
  const picks = parseSongs(await Promise.all((answer?.songs ?? []).map(withCover)));
  const fallback = result.status === 'blocked'
    ? "I can't help with that one. Ask me for songs instead."
    : "I couldn't come up with songs just now. Try again in a minute.";

  const { error } = await supabase.from('chat_messages').insert({
    room_id: asked.room_id,
    user_id: BOT_USER_ID,
    username: BOT_NAME,
    avatar_color: '#46e0d4',
    message: answer ? answer.reply : fallback,
    ...(picks.length ? { type: 'song_recs', payload: { songs: picks } } : {}),
    reply_to_id: asked.id,
    reply_snippet: { username: asked.username, message: asked.message, image_url: asked.image_url },
  });
  if (error) console.error('Bot reply insert error:', error);
}

// GET /api/chat?room_id=... — fetch recent chat messages for a room
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const roomId = searchParams.get('room_id');
  const limit = parseInt(searchParams.get('limit') || '50', 10);
  const before = searchParams.get('before');

  if (!roomId) {
    return Response.json({ error: 'Missing room_id' }, { status: 400 });
  }

  try {
    let query = supabase
      .from('chat_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false });

    if (before) query = query.lt('created_at', before);

    const { data, error } = await query.limit(limit);

    if (error) {
      console.error('Chat fetch error:', error);
      return Response.json({ error: 'Failed to fetch messages' }, { status: 500 });
    }

    return Response.json({
      messages: newestPageForDisplay(data || []),
      has_more: (data || []).length === limit,
    });
  } catch (error) {
    console.error('Chat API error:', error);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/chat — send a new chat message
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { room_id, user_id, username, avatar_color, message, image_url, song_ref, type, payload, reply_to_id, reply_snippet } = body;

    // type-only messages (e.g. game_invite) don't require message/image
    if (!room_id || !user_id || !username || (!message?.trim() && !image_url && !type)) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // ponytail: this only guards the API; the anon key can still insert rows directly.
    // Real fix is auth-backed identity.
    if (user_id === BOT_USER_ID || type === 'song_recs') {
      return Response.json({ error: 'Reserved for the bot' }, { status: 403 });
    }

    const newMessage = {
      room_id,
      user_id,
      username,
      avatar_color: avatar_color || '#6366f1',
      message: (message || '').trim().substring(0, 500),
      image_url: image_url || null,
      song_ref: song_ref || null,
      ...(type ? { type } : {}),
      ...(payload ? { payload } : {}),
      ...(reply_to_id ? { reply_to_id, reply_snippet } : {}),
    };

    const { data, error } = await supabase
      .from('chat_messages')
      .insert(newMessage)
      .select()
      .single();

    if (error) {
      console.error('Chat insert error:', error, '| room_id:', room_id, '| user:', username);
      return Response.json({ error: 'Failed to send message', detail: error.message }, { status: 500 });
    }

    if (type || !mentionsBot(data.message)) return Response.json({ message: data });

    const claim = await claimBotCall(request, room_id, user_id);
    if (claim === 'ok') after(() => replyAsBot(data));
    return Response.json({ message: data, bot: claim });
  } catch (error) {
    console.error('Chat POST error:', error);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}

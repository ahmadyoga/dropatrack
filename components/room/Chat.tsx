'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import Avatar from './ui/Avatar';
import Icon from './ui/Icon';
import Modal from './ui/Modal';
import GameInviteMessage from './game/GameInviteMessage';
import { useRoom } from './RoomContext';
import { AddButton } from './Discover';
import { isReasonable, ytSearch } from './hooks/useAutoSuggest';
import { BOT_NAME, BOT_USER_ID, activeMention, findMentions, readMentions, splitMentions } from '@/lib/mentions';
import { parseSongs } from '@/lib/songBot';
import { formatDuration } from '@/lib/youtube';
import type { ChatMessage, GameSession, SongRec } from '@/lib/types';

const BOT = { user_id: BOT_USER_ID, username: BOT_NAME };

function relTime(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h`;
}

interface ChatProps {
  chatMessages: ChatMessage[];
  chatInput: string;
  setChatInput: (s: string) => void;
  sendingChat: boolean;
  uploadingImage: boolean;
  unreadChatCount: number;
  botNotice: string | null;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  loadingOlderChat: boolean;
  hasOlderChat: boolean;
  onLoadOlderChat: () => Promise<void>;
  onSendChat: (imageUrl?: string, type?: string, payload?: unknown) => Promise<void>;
  onUploadImage: (file: File) => Promise<string | null>;
  onAddSongFromChat: (youtubeId: string, title: string, artist: string, duration: string) => Promise<void>;
  onPreviewImage: (url: string) => void;
  onSeen: () => void;
  onCreateGame: (gameType: 'minesweeper' | 'sudoku') => void;
  onJoinGame: (sessionId: string) => void;
  activeSession?: GameSession | null;
  activeSudokuSession?: GameSession | null;
  replyTo: ChatMessage | null;
  setReplyTo: (msg: ChatMessage | null) => void;
}

function isGameSummaryPayload(payload: unknown): payload is {
  game_type?: 'minesweeper' | 'sudoku';
  scores: Array<{ user_id: string; username?: string; wins: number; losses: number }>;
} {
  return Boolean(
    payload &&
    typeof payload === 'object' &&
    'scores' in payload &&
    Array.isArray((payload as { scores?: unknown }).scores)
  );
}

function isGameInvitePayload(payload: unknown): payload is GameSession {
  return Boolean(
    payload &&
    typeof payload === 'object' &&
    'id' in payload &&
    'level' in payload &&
    'players' in payload
  );
}

export default function Chat({
  chatMessages,
  chatInput,
  setChatInput,
  sendingChat,
  uploadingImage,
  unreadChatCount,
  botNotice,
  chatEndRef,
  loadingOlderChat,
  hasOlderChat,
  onLoadOlderChat,
  onSendChat,
  onUploadImage,
  onAddSongFromChat,
  onPreviewImage,
  onSeen,
  onCreateGame,
  onJoinGame,
  activeSession,
  activeSudokuSession,
  replyTo,
  setReplyTo,
}: ChatProps) {
  const { currentUser, users } = useRoom();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightedElRef = useRef<HTMLElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [showGameMenu, setShowGameMenu] = useState(false);
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [closedAt, setClosedAt] = useState<number | null>(null); // "@" position whose list was dismissed

  const taggable = [BOT, ...users.filter((u) => u.user_id !== currentUser?.user_id)];
  const typing = activeMention(chatInput, caret);
  const matches = typing && typing.start !== closedAt
    ? taggable.filter((p) => p.username.toLowerCase().includes(typing.query.toLowerCase()))
    : [];
  const picked = Math.min(pick, matches.length - 1);

  const insertMention = (username: string) => {
    if (!typing) return;
    const before = `${chatInput.slice(0, typing.start)}@${username} `;
    setChatInput(before + chatInput.slice(caret).trimStart());
    setCaret(before.length);
    setPick(0);
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
      chatInputRef.current?.setSelectionRange(before.length, before.length);
    });
  };

  const stageFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile(file);
      setPendingPreviewUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  }, []);

  const clearPending = () => { setPendingFile(null); setPendingPreviewUrl(null); };

  // Auto-grow the textarea with content, capped so it doesn't eat the screen
  useEffect(() => {
    const el = chatInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [chatInput]);

  const jumpToMessage = useCallback((id: string) => {
    const el = document.getElementById(`chat-msg-${id}`);
    if (!el) return; // not loaded — silent no-op per design
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightedElRef.current?.classList.remove('chat-msg-highlight');
    el.classList.add('chat-msg-highlight');
    highlightedElRef.current = el;
    highlightTimerRef.current = setTimeout(() => el.classList.remove('chat-msg-highlight'), 1200);
  }, []);

  const handleSend = async () => {
    if (!chatInput.trim() && !pendingFile) return;
    if (chatInput.trim().toLowerCase() === '/game') {
      setChatInput('');
      setShowGameMenu(true);
      return;
    }
    const mentions = findMentions(chatInput, taggable);
    const payload = mentions.length ? { mentions } : undefined;
    if (pendingFile) {
      const url = await onUploadImage(pendingFile);
      clearPending();
      if (url) await onSendChat(url, undefined, payload);
      else if (chatInput.trim()) await onSendChat(undefined, undefined, payload);
    } else {
      await onSendChat(undefined, undefined, payload);
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (matches.length > 0) {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step) { e.preventDefault(); setPick((picked + step + matches.length) % matches.length); return; }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        insertMention(matches[picked].username);
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setClosedAt(typing!.start); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        e.preventDefault();
        const file = items[i].getAsFile();
        if (file) stageFile(file);
        return;
      }
    }
  };

  const busy = sendingChat || uploadingImage;
  const handleScroll = async (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop > 0 || loadingOlderChat || !hasOlderChat) return;
    const oldHeight = el.scrollHeight;
    await onLoadOlderChat();
    requestAnimationFrame(() => { el.scrollTop = el.scrollHeight - oldHeight; });
  };

  return (
    <div
      className="pop col overflow-hidden room-list-panel"
      style={{ flex: 1, minHeight: 0, height: '100%', borderRadius: 16 }}
      onClick={onSeen}
      aria-label="Room chat"
      role="region"
    >
      {/* header */}
      <div className="flex items-center justify-between" style={{ padding: '13px 15px', borderBottom: '3px solid var(--outline)', background: 'var(--panel)', flexShrink: 0 }}>
        <div className="flex items-center gap-2">
          <h2 className="display" style={{ fontSize: 18, margin: 0 }}>Chat</h2>
        </div>
        {unreadChatCount > 0 && (
          <span className="chip" style={{ background: 'var(--pop-magenta)', color: 'var(--on-pop)' }}>{unreadChatCount} new</span>
        )}
      </div>

      {/* messages */}
      <div className="scroll col" onScroll={handleScroll} role="log" aria-live="polite" aria-relevant="additions" style={{ flex: 1, overflowY: 'auto', padding: 14, gap: 13 }}>
        {loadingOlderChat && (
          <div className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', textAlign: 'center' }}>Loading older messages…</div>
        )}
        {chatMessages.length === 0 && (
          <div className="mono" style={{ fontSize: 12, color: 'var(--ink-dim)', textAlign: 'center', margin: 'auto', lineHeight: 1.7 }}>
            No messages yet.<br />Say hi to the room ✨
          </div>
        )}
        {chatMessages.map((msg) => (
          <Bubble
            key={msg.id}
            msg={msg}
            isMe={msg.user_id === currentUser?.user_id}
            onAddSongFromChat={onAddSongFromChat}
            onPreviewImage={onPreviewImage}
            onJoinGame={onJoinGame}
            activeSession={activeSession}
            activeSudokuSession={activeSudokuSession}
            onReply={setReplyTo}
            onJumpToMessage={jumpToMessage}
          />
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* pending image preview bar */}
      {pendingPreviewUrl && (
        <div className="flex items-center gap-2" style={{ padding: '10px 13px', borderTop: '3px solid var(--outline)', background: 'var(--panel-2)', flexShrink: 0 }}>
          <img
            src={pendingPreviewUrl}
            alt="Image to send"
            style={{ width: 48, height: 48, borderRadius: 9, border: '2.5px solid var(--outline)', objectFit: 'cover', flexShrink: 0 }}
          />
          <div className="mono" style={{ fontSize: 12, flex: 1, color: 'var(--ink-soft)' }}>Image ready to send</div>
          <button
            className="btn btn-ghost btn-icon"
            onClick={clearPending}
            aria-label="Remove image"
            style={{ border: 'none', flexShrink: 0, width: 40, height: 40, padding: 0 }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {replyTo && (
        <div className="flex items-center gap-2" style={{ padding: '10px 13px', borderTop: '3px solid var(--outline)', background: 'var(--panel-2)', flexShrink: 0 }}>
          <div style={{ width: 3, alignSelf: 'stretch', background: 'var(--accent)', borderRadius: 2, flexShrink: 0 }} />
          <div className="col" style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 12 }}>Replying to {replyTo.username}</div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {replyTo.image_url && !replyTo.message ? '📷 Photo' : replyTo.message}
            </div>
          </div>
          <button
            className="btn btn-ghost btn-icon"
            onClick={() => setReplyTo(null)}
            aria-label="Cancel reply"
            style={{ border: 'none', flexShrink: 0, width: 40, height: 40, padding: 0 }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {botNotice && (
        <div role="status" className="mono" style={{ padding: '8px 15px', fontSize: 12, color: 'var(--ink-soft)', borderTop: '3px solid var(--outline)', background: 'var(--panel-2)', flexShrink: 0 }}>
          {botNotice}
        </div>
      )}

      {matches.length > 0 && (
        <div id="mention-list" role="listbox" aria-label="Tag someone" className="scroll" style={{ maxHeight: 220, overflowY: 'auto', borderTop: '3px solid var(--outline)', background: 'var(--panel-2)', flexShrink: 0 }}>
          {matches.map((p, i) => (
            <div
              key={p.user_id}
              id={`mention-${i}`}
              ref={i === picked ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              role="option"
              aria-selected={i === picked}
              className="flex items-center gap-2"
              // mousedown would blur the textarea before the click lands
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertMention(p.username)}
              onMouseEnter={() => setPick(i)}
              style={{ minHeight: 44, padding: '6px 15px', cursor: 'pointer', background: i === picked ? 'var(--panel-3)' : undefined }}
            >
              <Avatar seed={p.user_id} size={28} />
              <span style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.username}</span>
              {p.user_id === BOT_USER_ID && <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>song recommendations</span>}
            </div>
          ))}
        </div>
      )}

      {/* input row */}
      <div className="flex items-center gap-2" style={{ padding: '11px 13px', borderTop: '3px solid var(--outline)', background: 'var(--panel)', flexShrink: 0 }}>
        <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { if (e.target.files?.[0]) stageFile(e.target.files[0]); }} />
        <button
          className="btn pop-sm btn-icon"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          aria-label="Attach an image"
          title="Attach an image"
          style={{ flexShrink: 0, width: 44, height: 44, padding: 0 }}
        >
          <Icon name="image" size={19} />
        </button>
        <button
          className="btn pop-sm btn-icon"
          onClick={() => setShowGameMenu((open) => !open)}
          disabled={busy}
          aria-label="Start a game"
          aria-haspopup="dialog"
          title="Start a game"
          style={{ flexShrink: 0, width: 44, height: 44, padding: 0 }}
        >
          <Icon name="gamepad" size={19} />
        </button>
        <textarea
          ref={chatInputRef}
          className="field"
          rows={1}
          style={{ flex: 1, padding: '11px 14px', resize: 'none', overflowY: 'auto', maxHeight: 120, lineHeight: 1.35 }}
          placeholder="Message the room…"
          aria-label="Message the room"
          aria-autocomplete="list"
          aria-controls={matches.length > 0 ? 'mention-list' : undefined}
          aria-activedescendant={matches.length > 0 ? `mention-${picked}` : undefined}
          value={chatInput}
          onChange={(e) => {
            const at = e.target.selectionStart;
            setChatInput(e.target.value);
            setCaret(at);
            setPick(0);
            if (!activeMention(e.target.value, at)) setClosedAt(null);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={handleKey}
          onPaste={handlePaste}
          disabled={busy}
        />
        <button
          className="btn btn-accent pop-sm btn-icon"
          onClick={handleSend}
          disabled={busy || (!chatInput.trim() && !pendingFile)}
          aria-label="Send message"
          title="Send"
          style={{ flexShrink: 0, width: 44, height: 44, padding: 0 }}
        >
          {busy ? '…' : <Icon name="send" size={19} />}
        </button>
      </div>

      {showGameMenu && (
        <Modal title="Play a game" onClose={() => setShowGameMenu(false)} zIndex={900} width="min(360px, 92vw)">
            <button
              className="flex items-center gap-3"
              onClick={() => {
                setShowGameMenu(false);
                onCreateGame('minesweeper');
              }}
              style={{
                padding: '16px',
                background: 'var(--panel)',
                border: 0,
                borderBottom: '3px solid var(--outline)',
                cursor: 'pointer',
                color: 'var(--ink)',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 24 }}>💣</span>
              <span className="col" style={{ gap: 2 }}>
                <span style={{ fontWeight: 800 }}>Minesweeper</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>Multiplayer mine hunt</span>
              </span>
            </button>
            <button
              className="flex items-center gap-3"
              onClick={() => {
                setShowGameMenu(false);
                onCreateGame('sudoku');
              }}
              style={{
                padding: '16px',
                background: 'var(--panel)',
                border: 0,
                cursor: 'pointer',
                color: 'var(--ink)',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 24 }}>🔢</span>
              <span className="col" style={{ gap: 2 }}>
                <span style={{ fontWeight: 800 }}>Sudoku Race</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>First correct fill wins the cell</span>
              </span>
            </button>
        </Modal>
      )}
    </div>
  );
}

function Bubble({ msg, isMe, onAddSongFromChat, onPreviewImage, onJoinGame, activeSession, activeSudokuSession, onReply, onJumpToMessage }: {
  msg: ChatMessage; isMe: boolean;
  onAddSongFromChat: (youtubeId: string, title: string, artist: string, duration: string) => Promise<void>;
  onPreviewImage: (url: string) => void;
  onJoinGame: (sessionId: string) => void;
  activeSession?: GameSession | null;
  activeSudokuSession?: GameSession | null;
  onReply: (msg: ChatMessage) => void;
  onJumpToMessage: (id: string) => void;
}) {
  const { currentUser } = useRoom();
  const isBot = msg.user_id === BOT_USER_ID;
  const mentions = readMentions(msg.payload);
  const mentionsMe = !isMe && mentions.some((m) => m.user_id === currentUser?.user_id);
  const canReply = msg.type !== 'game_invite' && msg.type !== 'game_summary';
  return (
    <div id={`chat-msg-${msg.id}`} className="flex items-start gap-2 chat-bubble-row" style={{ flexDirection: isMe ? 'row-reverse' : 'row' }}>
      <div className="pop-sm" style={{ borderRadius: '50%', overflow: 'hidden', border: '2.5px solid var(--outline)', width: 34, height: 34, flexShrink: 0, background: 'var(--panel-2)' }}>
        <Avatar seed={msg.user_id} size={34} />
      </div>
      <div style={{ maxWidth: '76%', display: 'flex', flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start' }}>
        <div className="flex items-center gap-1" style={{ marginBottom: 3, flexDirection: isMe ? 'row-reverse' : 'row' }}>
          <span style={{ fontWeight: 700, fontSize: 12, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isMe ? 'You' : msg.username}
          </span>
          {isBot && <span className="chip" style={{ fontSize: 10, padding: '1px 6px' }}>Bot</span>}
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', flexShrink: 0 }}>
            {relTime(msg.created_at)}
          </span>
          {canReply && (
            <button
              className="btn btn-ghost btn-icon chat-reply-trigger"
              onClick={() => onReply(msg)}
              aria-label={`Reply to ${isMe ? 'your message' : msg.username}`}
              title="Reply"
              style={{ border: 'none', width: 28, height: 28, padding: 0, flexShrink: 0 }}
            >
              <Icon name="reply" size={13} />
            </button>
          )}
        </div>

        {msg.reply_snippet && msg.reply_to_id && (
          <div
            onClick={() => onJumpToMessage(msg.reply_to_id!)}
            className="mono"
            style={{
              cursor: 'pointer',
              fontSize: 11,
              color: 'var(--ink-dim)',
              borderLeft: '3px solid var(--accent)',
              padding: '3px 8px',
              marginBottom: 3,
              maxWidth: 220,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            <strong>{msg.reply_snippet.username}</strong>{' '}
            {msg.reply_snippet.image_url && !msg.reply_snippet.message ? '📷 Photo' : msg.reply_snippet.message}
          </div>
        )}

        {msg.type === 'game_invite' && isGameInvitePayload(msg.payload) && (
          <GameInviteMessage
            session={
              activeSession?.id === msg.payload.id
                ? activeSession
                : activeSudokuSession?.id === msg.payload.id
                  ? activeSudokuSession
                  : msg.payload
            }
            onJoin={onJoinGame}
            currentUserId={currentUser?.user_id || ''} 
          />
        )}

        {msg.type === 'game_summary' && (
          <div
            className="pop-sm col"
            style={{
              marginTop: 7,
              borderRadius: 13,
              padding: '12px 14px',
              background: 'var(--panel)',
              border: '2.5px solid var(--outline)',
              boxShadow: '4px 4px 0 var(--shadow)',
              width: '100%',
              maxWidth: 320,
              gap: 8,
            }}
          >
            <div className="flex items-center gap-2">
              <span style={{ fontSize: 22 }}>
                {isGameSummaryPayload(msg.payload) && msg.payload.game_type === 'sudoku' ? '🔢' : '💣'}
              </span>
              <div>
                <div style={{ fontWeight: 800, fontSize: 13 }}>
                  {isGameSummaryPayload(msg.payload) && msg.payload.game_type === 'sudoku' ? 'Sudoku Race Finished' : 'Minesweeper Finished'}
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>Final Score</div>
              </div>
            </div>
            {(isGameSummaryPayload(msg.payload) ? msg.payload.scores : []).map((score) => (
              <div key={score.user_id} className="flex items-center gap-2 mono" style={{ fontSize: 11 }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{score.username ?? score.user_id}</span>
                <span>{score.wins} wins</span>
                <span>{score.losses} losses</span>
              </div>
            ))}
          </div>
        )}

        {(msg.message || msg.image_url) && msg.type !== 'game_invite' && msg.type !== 'game_summary' && (
          <div
            className="pop-sm"
            style={{
              padding: msg.image_url && !msg.message ? 5 : '9px 12px',
              borderRadius: 13, fontSize: 14, fontWeight: 500, lineHeight: 1.4,
              background: isMe ? 'var(--panel-3)' : 'var(--panel-2)',
              ...(mentionsMe ? { borderColor: 'var(--pop-coral)' } : {}),
              color: 'var(--ink)',
              wordBreak: 'break-word',
            }}
          >
            {msg.image_url && (
              <img
                src={msg.image_url}
                onClick={() => onPreviewImage(msg.image_url!)}
                style={{ display: 'block', maxWidth: 220, maxHeight: 200, borderRadius: 9, border: '2px solid var(--outline)', cursor: 'zoom-in', objectFit: 'cover' }}
                alt={`Image from ${isMe ? 'you' : msg.username}`}
              />
            )}
            {msg.message && <div style={{ padding: msg.image_url ? '6px 4px 2px' : 0 }}>
              {splitMentions(msg.message, [BOT_NAME, ...mentions.map((m) => m.username)]).map((part, i) =>
                part.name ? <strong key={i} style={{ color: 'var(--accent-ink)' }}>{part.text}</strong> : part.text)}
            </div>}
          </div>
        )}

        {msg.type === 'song_recs' && parseSongs((msg.payload as { songs?: unknown } | null)?.songs).map((song) => (
          <SongRecCard key={`${song.artist}-${song.title}`} song={song} onAdd={onAddSongFromChat} />
        ))}

        {msg.song_ref && (
          <div className="flex items-center gap-2 pop-sm" style={{ marginTop: 7, borderRadius: 11, padding: 8, maxWidth: 300 }}>
            <div style={{ width: 46, height: 46, borderRadius: 9, overflow: 'hidden', border: '2.5px solid var(--outline)', flexShrink: 0 }}>
              {/* same thumbnail convention the server uses when YouTube gives none */}
              <img
                src={`https://img.youtube.com/vi/${msg.song_ref.youtube_id}/mqdefault.jpg`}
                alt=""
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', letterSpacing: '.08em' }}>YOUTUBE</div>
              <div style={{ fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{msg.song_ref.title}</div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{msg.song_ref.artist} · {msg.song_ref.duration}</div>
            </div>
            <ChatSongAdd songRef={msg.song_ref} onAdd={onAddSongFromChat} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Song card add: same quiet button as Discover, with queued / adding / failed states. */
function ChatSongAdd({ songRef, onAdd }: {
  songRef: NonNullable<ChatMessage['song_ref']>;
  onAdd: (youtubeId: string, title: string, artist: string, duration: string) => Promise<void>;
}) {
  const { queue, canAddSongs } = useRoom();
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const queued = queue.some((q) => q.youtube_id === songRef.youtube_id);
  if (!canAddSongs) return null;
  return (
    <div className="col items-center" style={{ flexShrink: 0, gap: 2 }}>
      <AddButton
        queued={queued}
        adding={adding}
        title={songRef.title}
        onAdd={async () => {
          setAdding(true); setFailed(false);
          try { await onAdd(songRef.youtube_id, songRef.title, songRef.artist, songRef.duration); }
          catch { setFailed(true); }
          finally { setAdding(false); }
        }}
      />
      {failed && <span role="alert" className="mono" style={{ fontSize: 11, color: 'var(--ink)' }}>⚠️ Failed, retry</span>}
    </div>
  );
}

/** A bot pick. YouTube is searched only on Add: search.list allows about 100 calls a day. */
function SongRecCard({ song, onAdd }: {
  song: SongRec;
  onAdd: (youtubeId: string, title: string, artist: string, duration: string) => Promise<void>;
}) {
  const { queue, canAddSongs } = useRoom();
  const [videoId, setVideoId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setAdding(true); setError(null);
    try {
      const results = await ytSearch(`${song.artist} ${song.title}`);
      const hit = results?.find(isReasonable);
      if (!hit) {
        setError(results ? 'Not found on YouTube' : "YouTube search isn't available, try later");
        return;
      }
      if (!queue.some((q) => q.youtube_id === hit.id)) {
        await onAdd(hit.id, hit.title, song.artist, formatDuration(hit.durationSeconds));
      }
      setVideoId(hit.id);
    } catch { setError('Failed, retry'); }
    finally { setAdding(false); }
  };

  return (
    <div className="flex items-center gap-2 pop-sm" style={{ marginTop: 7, borderRadius: 11, padding: 8, width: 300, maxWidth: '100%' }}>
      <div className="flex items-center justify-center" style={{ width: 46, height: 46, borderRadius: 9, overflow: 'hidden', border: '2.5px solid var(--outline)', background: 'var(--panel-3)', flexShrink: 0 }}>
        {song.thumbnail
          ? <img src={song.thumbnail} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : <span aria-hidden="true">🎵</span>}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 13, wordBreak: 'break-word' }}>{song.title}</div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', wordBreak: 'break-word' }}>{song.artist}</div>
        {error && <div role="alert" className="mono" style={{ fontSize: 11 }}>⚠️ {error}</div>}
      </div>
      {canAddSongs && (
        <AddButton
          queued={videoId !== null && queue.some((q) => q.youtube_id === videoId)}
          adding={adding}
          title={song.title}
          onAdd={add}
        />
      )}
    </div>
  );
}

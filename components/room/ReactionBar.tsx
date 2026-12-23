'use client';

import { useRef } from 'react';
import { spawnReactions } from './ui/spawnReactions';
import { useRoom } from './RoomContext';
import Icon from './ui/Icon';

const EMOJI = [
  '❤️','🔥','😂','👍','🎉','🙌','🫶','💀',
  '😍','🤩','😭','😤','🤯','🥹','😎','🫡',
  '💯','✨','⚡','🌊','🎵','🎶','🪩','🚀',
  '👀','💅','🫠','😴','🤌','👻','🫀','🎸',
];

export default function ReactionBar() {
  const { broadcast } = useRoom();
  const trackRef = useRef<HTMLDivElement>(null);

  const fire = (emoji: string) => {
    spawnReactions(emoji, 8);
    broadcast('reaction', { emoji });
  };

  // For mouse users, who can't swipe: page forward, then loop back to the start.
  const slide = () => {
    const el = trackRef.current;
    if (!el) return;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + el.clientWidth * 0.8 });
  };

  return (
    <div
      role="group"
      aria-label="Send a reaction to the room"
      style={{ padding: '4px 2px' }}
    >
      <div className="flex items-center justify-between gap-2">
        <div ref={trackRef} className="reaction-track noscb">
          {EMOJI.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => fire(e)}
              aria-label={`React ${e}`}
              className="reaction-btn"
              style={{
                fontSize: 22, width: 44, height: 44, flexShrink: 0, borderRadius: 12,
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'transform .08s',
              }}
              onMouseDown={(ev) => { (ev.currentTarget as HTMLElement).style.transform = 'scale(.85)'; }}
              onMouseUp={(ev) => { (ev.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
              onMouseLeave={(ev) => { (ev.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
            >
              {e}
            </button>
          ))}
        </div>
        <button
          className="btn pop-sm btn-icon"
          onClick={slide}
          aria-label="More reactions"
          title="More reactions"
          style={{ flexShrink: 0, width: 44, height: 44, padding: 0 }}
        >
          <Icon name="chevR" size={18} />
        </button>
      </div>
    </div>
  );
}

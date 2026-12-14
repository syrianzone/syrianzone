import React from 'react';
import { Check } from 'lucide-react';
import type { Level } from '../../_lib/chessAi';

// Approximate difficulty labels for the local search levels. These never enter
// the rated matchmaking or rating calculation on the server.
export const BOTS = {
  easy: { label: 'سهل', elo: 600 },
  medium: { label: 'متوسط', elo: 1200 },
  hard: { label: 'صعب', elo: 1800 },
} satisfies Record<Level, { label: string; elo: number }>;

export function BotPortrait({ level }: { level: Level }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className="chess-bot" data-level={level}>
      <g fill="currentColor" stroke="var(--bot-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M12 69Q12 51 32 51T52 69" />
        <path fill="var(--bot-ink)" d="M24 50H40L36 59H28Z" />
        {level === 'easy' && <><path d="M32 22L26 10" /><circle cx="25" cy="9" r="5" /></>}
        {level === 'medium' && <path d="M13 25L6 10L23 19H41L58 10L51 25" />}
        {level === 'hard' && <path d="M19 22L13 5L25 12L32 2L39 12L51 5L45 22Z" />}
        <rect x="3" y="29" width="58" height="14" rx="5" />
        <rect x="9" y="18" width="46" height="35" rx={level === 'easy' ? 16 : 11} />
        <path d="M16 24Q18 21 24 21H34" stroke="var(--bot-light)" fill="none" />
        <rect x="14" y="27" width="36" height="19" rx="9" fill="var(--bot-ink)" />
        <path fill="none" strokeWidth="3.5" stroke="var(--bot-light)" d={
          level === 'easy' ? 'M20 37Q23 30 26 37M38 37Q41 30 44 37'
            : level === 'medium' ? 'M24 33V39M40 33V39' : 'M20 33L27 37M44 33L37 37'
        } />
        {level !== 'hard' && <path stroke="currentColor" fill="none" strokeWidth="2" d="M29 40Q32 43 35 40" />}
      </g>
    </svg>
  );
}

export function BotPicker({ level, onChange }: { level: Level; onChange: (level: Level) => void }) {
  return (
    <div role="group" aria-label="مستوى الحاسوب" className="chess-levels grid grid-cols-3 gap-2 p-3">
      {(Object.keys(BOTS) as Level[]).map((id) => (
        <button key={id} type="button" aria-pressed={level === id} onClick={() => onChange(id)}
          className="chess-choice relative flex flex-col items-center rounded-lg border-2 py-2 text-sm font-bold">
          {level === id && <Check className="absolute end-1 top-1 size-4 text-primary" aria-hidden />}
          <span className="size-12"><BotPortrait level={id} /></span>
          {BOTS[id].label}
          <span dir="ltr" className="text-xs tabular-nums text-muted-foreground">Elo ≈{BOTS[id].elo}</span>
        </button>
      ))}
    </div>
  );
}

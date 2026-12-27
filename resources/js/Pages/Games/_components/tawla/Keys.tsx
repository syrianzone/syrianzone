import React, { useEffect, useRef, useState } from 'react';
import { MessageCircleQuestion, Undo2 } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { playSound } from '../../_lib/gameSounds';
import { DieFace } from './art';

const RATTLE_MS = 150;

/** Held down, the dice rattle in the hand; let go, they are thrown. */
export function ThrowKey({ onThrow, children }: { onThrow: () => void; children: React.ReactNode }): React.ReactElement {
  const [shaking, setShaking] = useState(false);
  const letGo = useRef(-Infinity);
  useEffect(() => {
    if (!shaking) return;
    playSound('rattle');
    const timer = window.setInterval(() => playSound('rattle'), RATTLE_MS);
    return () => window.clearInterval(timer);
  }, [shaking]);
  return (
    <button
      type="button"
      className={cn('sz-tawla__throw', shaking && 'sz-tawla__throw--shaking')}
      onPointerDown={(event) => event.button === 0 && setShaking(true)}
      onPointerCancel={() => setShaking(false)}
      // A mouse that is dragged off the key lets go somewhere else.
      onPointerLeave={() => setShaking(false)}
      onPointerUp={(event) => {
        if (!shaking) return;
        letGo.current = event.timeStamp;
        setShaking(false);
        onThrow();
      }}
      onContextMenu={(event) => event.preventDefault()}
      // From the keyboard, or a screen reader: after a finger it has been thrown already.
      onClick={(event) => event.timeStamp - letGo.current > 700 && onThrow()}
    >
      <span className="sz-tawla__hand" aria-hidden="true">
        <DieFace value={6} />
        <DieFace value={5} />
      </span>
      {children}
    </button>
  );
}

interface KeysProps {
  /** What to press when somebody here is to throw; otherwise whose turn it is. */
  throwing: string | null;
  state: string;
  mayUndo: boolean;
  mayAsk: boolean;
  asked: boolean;
  onThrow: () => void;
  onUndo: () => void;
  onAsk: () => void;
}

/** Under the board: a move back, the dice, and what the watchers think. */
export function Keys({ throwing, state, mayUndo, mayAsk, asked, onThrow, onUndo, onAsk }: KeysProps): React.ReactElement {
  return (
    <div className="sz-tawla__keys" data-focus-group="keys">
      <button type="button" className="sz-tawla__key" disabled={!mayUndo} onClick={onUndo}>
        <Undo2 aria-hidden="true" />
        تراجع
      </button>
      {throwing ? (
        <ThrowKey onThrow={onThrow}>{throwing}</ThrowKey>
      ) : (
        <p className="sz-tawla__state" aria-hidden="true">
          {state}
        </p>
      )}
      <button type="button" className="sz-tawla__key" disabled={!mayAsk} aria-pressed={asked} onClick={onAsk}>
        <MessageCircleQuestion aria-hidden="true" />
        شو رأيكن؟
      </button>
    </div>
  );
}
